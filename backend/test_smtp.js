const nodemailer = require('nodemailer');
require('dotenv').config();

const emailHost = process.env.EMAIL_HOST || 'smtp-relay.brevo.com';
const emailPort = parseInt(process.env.EMAIL_PORT || '587', 10);
const emailUser = process.env.EMAIL_USER;
const emailPass = process.env.EMAIL_PASS;
const emailFrom = process.env.EMAIL_FROM || 'no-reply@medivoice.ai';

if (!emailUser || !emailPass) {
  console.error('EMAIL_USER and EMAIL_PASS must be configured in environment variables to test SMTP.');
  process.exit(1);
}

async function testSMTP() {
  console.log('Initializing SMTP transport with nodemailer (debug: true)...');
  const transporter = nodemailer.createTransport({
    host: emailHost,
    port: emailPort,
    secure: false, // true for 465, false for other ports
    debug: true,
    logger: true,
    auth: {
      user: emailUser,
      pass: emailPass,
    },
  });

  const mailOptions = {
    from: `"Doctor System" <${emailFrom}>`,
    to: 'blackholeinfiverse74@gmail.com',
    subject: 'MediVoice SMTP test',
    text: 'This is a test of Brevo SMTP relay connection.',
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('SMTP test successful! Message ID:', info.messageId);
  } catch (err) {
    console.error('SMTP test failed:', err);
  }
}

testSMTP();
