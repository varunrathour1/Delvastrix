// Joins the compiled Tailwind CSS with our hand-written CSS into the single ../styles.css file.
const fs = require('fs');
const path = require('path');

const parts = ['tailwind.out.css', 'site.css', 'chat.css'];
const css = parts
  .map((file) => fs.readFileSync(path.join(__dirname, file), 'utf8').trim())
  .join('\n');

fs.writeFileSync(path.join(__dirname, '..', 'styles.css'), css + '\n');
fs.unlinkSync(path.join(__dirname, 'tailwind.out.css'));
console.log('styles.css written (' + css.length + ' bytes)');
