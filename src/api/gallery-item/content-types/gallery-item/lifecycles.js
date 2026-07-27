'use strict';
const { copyMediaUrl } = require('../../../../utils/image-url-sync');
module.exports = {
  async afterCreate(event) { await copyMediaUrl(event, 'image', 'imageUrl'); },
  async afterUpdate(event) { await copyMediaUrl(event, 'image', 'imageUrl'); },
};
