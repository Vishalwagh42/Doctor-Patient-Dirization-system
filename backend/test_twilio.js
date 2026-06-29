const twilio = require('twilio');
require('dotenv').config();

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;

if (!accountSid || !authToken) {
  console.error('TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set in environment variables.');
  process.exit(1);
}

const client = twilio(accountSid, authToken);

async function testTwilio() {
  console.log('Testing Twilio credentials...');
  try {
    const account = await client.api.v2010.accounts(accountSid).fetch();
    console.log('Success! Connected to Twilio account name:', account.friendlyName);
    
    // Check incoming phone numbers
    const numbers = await client.incomingPhoneNumbers.list({ limit: 5 });
    console.log('\nAvailable Twilio numbers:');
    if (numbers.length === 0) {
      console.log('No purchased numbers.');
    } else {
      numbers.forEach(n => console.log(`- ${n.phoneNumber} (Sid: ${n.sid})`));
    }
    
    // Check verify services
    const services = await client.verify.v2.services.list({ limit: 5 });
    console.log('\nAvailable Verify Services:');
    if (services.length === 0) {
      console.log('No Verify Services.');
    } else {
      services.forEach(s => console.log(`- ${s.friendlyName} (Sid: ${s.sid})`));
    }
  } catch (err) {
    console.error('Twilio test failed with error:', err.message);
    if (err.code) {
      console.error('Twilio error code:', err.code);
    }
  }
}

testTwilio();
