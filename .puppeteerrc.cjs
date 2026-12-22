const { join } = require('path');
module.exports = {
  cacheDirectory: join(__dirname, 'vendor', 'puppeteer-cache'),
};
