const twilio = require('twilio');
require('dotenv').config();

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const fromNumber = process.env.TWILIO_PHONE_NUMBER;

if (!accountSid || !authToken || !fromNumber) {
  console.error('TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER must be set in environment variables.');
  process.exit(1);
}

const client = twilio(accountSid, authToken);

const recipients = ['+919309424359', '+918767066260'];

async function testSend() {
  console.log(`Attempting to send real test SMS from ${fromNumber}...`);
  for (const to of recipients) {
    try {
      console.log(`\nSending to ${to}...`);
      const message = await client.messages.create({
        body: `MediVoice Test: This is a real test SMS from your backend system. If you receive this, SMS sending works perfectly!`,
        from: fromNumber,
        to: to
      });
      console.log(`✅ Success! Message sent to ${to}. SID: ${message.sid}, status: ${message.status}`);
    } catch (err) {
      console.error(`❌ Failed to send to ${to}:`, err.message);
      if (err.code) {
        console.error(`Twilio Error Code: ${err.code}`);
      }
    }
  }
}

testSend();
