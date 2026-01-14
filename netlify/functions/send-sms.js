const TWILIO_API_BASE = "https://api.twilio.com/2010-04-01/Accounts";

const buildMessage = ({ owner, task, due, time, note }) => {
  const parts = [`New chore for ${owner}: ${task}`];
  if (due) {
    const timePart = time ? ` at ${time}` : "";
    parts.push(`Due ${due}${timePart}`);
  }
  if (note) {
    parts.push(`Note: ${note}`);
  }
  return parts.join(". ");
};

const sendTwilioMessage = async ({ accountSid, authToken, from, to, body }) => {
  const url = `${TWILIO_API_BASE}/${accountSid}/Messages.json`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ To: to, From: from, Body: body })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Twilio error ${response.status}: ${errorText}`);
  }

  return response.json();
};

const withCors = (statusCode, bodyObj) => ({
  statusCode,
  headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  },
  body: JSON.stringify(bodyObj)
});

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return withCors(200, { ok: true });
  }

  if (event.httpMethod !== "POST") {
    return withCors(405, { error: "Method not allowed" });
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  const toBecky = process.env.TWILIO_TO_BECKY;
  const toMarshall = process.env.TWILIO_TO_MARSHALL;

  if (!accountSid || !authToken || !from) {
    return withCors(500, { error: "Missing Twilio configuration" });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (error) {
    return withCors(400, { error: "Invalid JSON" });
  }

  const { owner, task, due, time, note } = payload;
  if (!owner || !task) {
    return withCors(400, { error: "Missing owner or task" });
  }

  const recipients = [];
  if (owner === "Becky") {
    if (toBecky) recipients.push({ label: "Becky", number: toBecky });
  } else if (owner === "Marshall") {
    if (toMarshall) recipients.push({ label: "Marshall", number: toMarshall });
  } else if (owner === "Both") {
    if (toBecky) recipients.push({ label: "Becky", number: toBecky });
    if (toMarshall) recipients.push({ label: "Marshall", number: toMarshall });
  } else {
    return withCors(400, { error: "Unknown owner" });
  }

  if (recipients.length === 0) {
    return withCors(500, { error: "No recipients configured" });
  }

  const body = buildMessage({ owner, task, due, time, note });
  try {
    const results = [];
    for (const recipient of recipients) {
      const message = await sendTwilioMessage({
        accountSid,
        authToken,
        from,
        to: recipient.number,
        body
      });
      results.push({ owner: recipient.label, sid: message.sid });
    }
    return withCors(200, { ok: true, sent: results });
  } catch (error) {
    return withCors(500, { error: error.message });
  }
};
