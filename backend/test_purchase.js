const twilio = require('twilio');
require('dotenv').config();

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;

if (!accountSid || !authToken) {
  console.error('TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN must be set in environment variables.');
  process.exit(1);
}

const client = twilio(accountSid, authToken);

async function attemptPurchase() {
  console.log('Using Account SID:', accountSid);
  try {
    // 1. Check existing numbers
    console.log('Checking existing numbers...');
    const existingNumbers = await client.incomingPhoneNumbers.list({ limit: 5 });
    if (existingNumbers.length > 0) {
      console.log('Found existing numbers:');
      existingNumbers.forEach(n => console.log(`- PhoneNumber: ${n.phoneNumber}, Sid: ${n.sid}`));
      return;
    }

    console.log('No purchased numbers found. Attempting to find a free US phone number to purchase...');
    
    // 2. Search for available local US numbers
    const available = await client.availablePhoneNumbers('US').local.list({ limit: 1 });
    if (available.length === 0) {
      console.log('No available US phone numbers found.');
      return;
    }

    const numberToBuy = available[0].phoneNumber;
    console.log(`Found available number: ${numberToBuy}. Attempting to purchase...`);

    // 3. Purchase the number
    const purchased = await client.incomingPhoneNumbers.create({
      phoneNumber: numberToBuy,
      friendlyName: 'MediVoice Patient Activation Line'
    });

    console.log('\n🎉 SUCCESS! Programmatically purchased Twilio phone number:');
    console.log('Phone Number:', purchased.phoneNumber);
    console.log('Sid:', purchased.sid);
    console.log('\nUpdating backend/.env file is next.');
  } catch (err) {
    console.error('\n❌ Purchase attempt failed with error:', err.message);
    if (err.code) {
      console.error('Twilio Error Code:', err.code);
    }
  }
}

attemptPurchase();
