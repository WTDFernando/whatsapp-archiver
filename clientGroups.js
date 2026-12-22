const config = require('./config');

// Ignores capitals, spaces and the long dashes phones sometimes insert, so
// "FB Manager-Saman", "fb manager - Saman" and "FB Manager – Saman" all count.
function normalize(name) {
  return (name || '').toString().toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, '');
}

function isClientGroup(groupName) {
  return normalize(groupName).startsWith(normalize(config.CLIENT_GROUP_PREFIX));
}

// "FB Manager - Saman" -> "Saman"
function clientName(groupName) {
  const name = groupName.replace(/^[^-–—]*[-–—]/, '').replace(/^[\s'"‘’“”]+|[\s'"‘’“”]+$/g, '');
  return name || groupName;
}

module.exports = { isClientGroup, clientName };
