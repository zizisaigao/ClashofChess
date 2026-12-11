/* Produce a portable, single-file edition without a package install or bundler. */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
let page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
page = page.replace('<link rel="stylesheet" href="src/styles.css">', () => `<style>\n${fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8')}\n</style>`);
for (const file of ['engine.js', 'pieces.js', 'app.js']) {
  const source = fs.readFileSync(path.join(root, 'src', file), 'utf8').replace(/<\/script/gi, '<\\/script');
  page = page.replace(`<script src="src/${file}"></script>`, () => `<script>\n${source}\n</script>`);
}
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist', 'ClashofChess.html'), page);
console.log('Built dist/ClashofChess.html — self-contained, no network dependencies.');
