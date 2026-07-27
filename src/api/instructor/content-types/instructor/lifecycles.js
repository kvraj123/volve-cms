'use strict';
const { copyMediaUrl } = require('../../../../utils/image-url-sync');
module.exports = {
  async afterCreate(event) { await copyMediaUrl(event, 'photo', 'image'); },
  async afterUpdate(event) { await copyMediaUrl(event, 'photo', 'image'); },
};
