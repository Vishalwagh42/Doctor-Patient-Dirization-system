const https = require('https');
require('dotenv').config();

const brevoApiKey = process.env.BREVO_API_KEY;

if (!brevoApiKey) {
  console.error('Error: BREVO_API_KEY is not configured in the environment.');
  process.exit(1);
}

function testEmail() {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      sender: {
        name: "Doctor System",
        email: "vijaydhavan04@gmail.com"
      },
      to: [
        {
          email: "blackholeinfiverse74@gmail.com"
        }
      ],
      subject: "Test Brevo Email API",
      htmlContent: "<h3>This is a test activation email via HTTP API.</h3>"
    });

    const options = {
      hostname: 'api.brevo.com',
      port: 443,
      path: '/v3/smtp/email',
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': brevoApiKey,
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(postData)
      }
    };

    console.log('Sending test email via Brevo HTTP API...');
    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        console.log(`Email Response Status: ${res.statusCode}`);
        console.log(`Email Response Body: ${body}`);
        resolve({ status: res.statusCode, body });
      });
    });

    req.on('error', err => {
      console.error('Email Request Error:', err);
      reject(err);
    });

    req.write(postData);
    req.end();
  });
}

function testSMS() {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      sender: "DoctorSys",
      recipient: "+919309424359",
      content: "MediVoice Patient Activation: Test OTP is 123456.",
      type: "transactional"
    });

    const options = {
      hostname: 'api.brevo.com',
      port: 443,
      path: '/v3/transactionalSMS/sms',
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': brevoApiKey,
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(postData)
      }
    };

    console.log('\nSending test SMS via Brevo HTTP API...');
    const req = https.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        console.log(`SMS Response Status: ${res.statusCode}`);
        console.log(`SMS Response Body: ${body}`);
        resolve({ status: res.statusCode, body });
      });
    });

    req.on('error', err => {
      console.error('SMS Request Error:', err);
      reject(err);
    });

    req.write(postData);
    req.end();
  });
}

async function run() {
  try {
    await testEmail();
    await testSMS();
  } catch (e) {
    console.error('Test run failed:', e);
  }
}

run();
