const nodemailer = require('nodemailer');
require('dotenv').config();

const emailHost = process.env.EMAIL_HOST || 'smtp-relay.brevo.com';
const emailPort = parseInt(process.env.EMAIL_PORT || '587', 10);
const emailPass = process.env.EMAIL_PASS;

if (!emailPass) {
  console.error('EMAIL_PASS must be configured in environment variables to test SMTP usernames.');
  process.exit(1);
}

const usernames = [
  'vijaydhavan04@gmail.com',
  'vishalwagh4242@gmail.com'
];

async function testUsername(user) {
  console.log(`Testing SMTP with Username: ${user}...`);
  const transporter = nodemailer.createTransport({
    host: emailHost,
    port: emailPort,
    secure: false,
    auth: {
      user: user,
      pass: emailPass,
    },
  });

  try {
    await transporter.verify();
    console.log(`>>> SUCCESS! Authenticated successfully with username: ${user}\n`);
    return true;
  } catch (err) {
    console.log(`Failed for ${user}: ${err.message}\n`);
    return false;
  }
}

async function run() {
  for (const user of usernames) {
    const success = await testUsername(user);
    if (success) {
      console.log(`Found active SMTP username: ${user}`);
      break;
    }
  }
}

run();
