import axios from 'axios';

async function run() {
  const email = process.env.TEST_EMAIL;
  const password = process.env.TEST_PASSWORD;
  const deviceIdentifier = process.env.TEST_DEVICE_ID;
  const apiUrl = process.env.TEST_API_URL ?? 'http://localhost:3000/api/v1';

  if (!email || !password || !deviceIdentifier) {
    console.error('Set TEST_EMAIL, TEST_PASSWORD, and TEST_DEVICE_ID before running this script.');
    process.exitCode = 1;
    return;
  }

  try {
    const loginRes = await axios.post(`${apiUrl}/auth/login`, {
      email,
      password,
      deviceIdentifier,
      platform: 'WEB'
    });

    const token = loginRes.data.data.accessToken;

    const wsRes = await axios.get(`${apiUrl}/workspaces?page=1&limit=10`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    console.log("RESPONSE:", JSON.stringify(wsRes.data, null, 2));
  } catch (err) {
    if (err.response) {
      console.log('Error Response:', JSON.stringify(err.response.data, null, 2));
    } else {
      console.error(err);
    }
  }
}

run();
