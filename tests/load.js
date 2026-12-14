// Loads the browser scripts into Node the same way index.html does, in order.
'use strict';
for (const file of ['util', 'template', 'diff', 'search', 'data', 'storage']) require(`../js/lib/${file}.js`);
require('../js/data/samples.js');
module.exports = globalThis.PV;
