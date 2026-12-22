const { Message } = require('whatsapp-web.js');
const { isClientGroup } = require('./clientGroups');

// Runs inside the WhatsApp Web page. Only reads the list of group names.
function listGroups() {
  return window.require('WAWebCollections').Chat.getModelsArray()
    .map(chat => ({ id: chat.id._serialized || chat.id.$1, name: chat.name || chat.formattedTitle }))
    .filter(chat => chat.id && chat.id.endsWith('@g.us'));
}

// Runs inside the WhatsApp Web page. Returns messages received since a time.
async function readMessages(chatId, sinceSeconds) {
  const chat = window.require('WAWebCollections').Chat.getModelsArray()
    .find(c => (c.id._serialized || c.id.$1) === chatId);
  const oldest = () => Math.min(...chat.msgs.getModelsArray().map(m => m.t || Infinity));
  for (let i = 0; i < 50 && oldest() > sinceSeconds; i++) {
    let loaded = null;
    try {
      loaded = await window.require('WAWebChatLoadMessages').loadEarlierMsgs({ chat });
    } catch (e) {
      // nothing more can be loaded
    }
    if (!loaded || !loaded.length) break;
  }
  return chat.msgs.getModelsArray()
    .filter(m => m.t > sinceSeconds && !m.id.fromMe && m.type !== 'gp2') // gp2 = group notices
    .sort((a, b) => a.t - b.t)
    .map(m => window.WWebJS.getMessageModel(m));
}

// Returns messages received in client groups since a time (in ms), oldest
// first. Messages in other chats are never read.
async function findMissedMessages(client, since) {
  const groups = (await client.pupPage.evaluate(listGroups)).filter(g => isClientGroup(g.name));
  const found = [];
  for (const group of groups) {
    const messages = await client.pupPage.evaluate(readMessages, group.id, Math.floor(since / 1000));
    for (const data of messages) {
      found.push({ msg: new Message(client, data), chatId: group.id, groupName: group.name });
    }
  }
  return found;
}

module.exports = { findMissedMessages };
