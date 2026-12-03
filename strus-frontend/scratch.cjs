const http = require('http');

const token = process.env.DEV_ACCESS_TOKEN;

const req = http.request({
  hostname: 'localhost',
  port: 3000,
  path: '/api/v1/users/search?q=Demo&page=1',
  method: 'GET',
  headers: token
    ? { 'Authorization': `Bearer ${token}` }
    : {}
}, res => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => console.log(res.statusCode, data));
});
req.end();
