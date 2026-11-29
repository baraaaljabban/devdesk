const fs = require('fs');
const path = require('path');

const backupDir = process.argv[2];
const FONT = 'CaskaydiaCove NF';
const PWSH_GUID = '{574e775e-4f2a-5b96-ac1e-a2962a402336}';

function stripJsonc(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const n = text[i + 1];
    if (inString) {
      out += c;
      if (c === '\\') { out += n; i++; }
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; out += c; continue; }
    if (c === '/' && n === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++; i++; continue; }
    out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function backup(file) {
  fs.mkdirSync(backupDir, { recursive: true });
  const name = file.replace(/[:\\/]+/g, '_');
  fs.copyFileSync(file, path.join(backupDir, name));
}

const scheme = {
  name: 'devdesk',
  background: '#0F1117',
  foreground: '#E6E6F0',
  cursorColor: '#B794F6',
  selectionBackground: '#2E3450',
  black: '#1B1E28',
  red: '#FF6B81',
  green: '#5EE6A8',
  yellow: '#FFD166',
  blue: '#6CB6FF',
  purple: '#B794F6',
  cyan: '#5FD4E8',
  white: '#D8DEE9',
  brightBlack: '#4C5370',
  brightRed: '#FF8FA0',
  brightGreen: '#8AF0C2',
  brightYellow: '#FFE09A',
  brightBlue: '#9CCEFF',
  brightPurple: '#D2B8FF',
  brightCyan: '#8FE4F2',
  brightWhite: '#FFFFFF',
};

function configureWindowsTerminal() {
  const file = path.join(process.env.LOCALAPPDATA, 'Packages', 'Microsoft.WindowsTerminal_8wekyb3d8bbwe', 'LocalState', 'settings.json');
  if (!fs.existsSync(file)) { console.log('[wt] settings.json not found, skipping'); return; }
  backup(file);
  const s = JSON.parse(stripJsonc(fs.readFileSync(file, 'utf8')));

  s.schemes = (s.schemes || []).filter((x) => x.name !== scheme.name).concat([scheme]);
  s.theme = 'dark';
  s.profiles = s.profiles || {};
  if (Array.isArray(s.profiles)) s.profiles = { list: s.profiles };
  s.profiles.defaults = Object.assign({}, s.profiles.defaults, {
    colorScheme: 'devdesk',
    font: Object.assign({}, (s.profiles.defaults || {}).font, { face: FONT, size: 12 }),
    opacity: 88,
    useAcrylic: true,
    padding: '14, 10, 14, 10',
    cursorShape: 'bar',
    antialiasingMode: 'cleartype',
    intenseTextStyle: 'bright',
  });

  const list = s.profiles.list || [];
  const pwsh = list.find((p) => p.source === 'Windows.Terminal.PowershellCore') || list.find((p) => p.guid === PWSH_GUID);
  s.defaultProfile = pwsh ? pwsh.guid : PWSH_GUID;
  if (pwsh) Object.assign(pwsh, { hidden: false, name: 'PowerShell 7' });

  s.copyOnSelect = true;
  s.launchMode = s.launchMode || 'default';
  s.initialCols = 140;
  s.initialRows = 36;

  fs.writeFileSync(file, JSON.stringify(s, null, 4));
  console.log(`[wt] updated, default profile ${s.defaultProfile}`);
}

function configureVsCode() {
  const file = path.join(process.env.APPDATA, 'Code', 'User', 'settings.json');
  if (!fs.existsSync(file)) { console.log('[vscode] settings.json not found, skipping'); return; }
  let text = fs.readFileSync(file, 'utf8');
  if (/"terminal\.integrated\.fontFamily"/.test(text)) { console.log('[vscode] terminal font already set, leaving it'); return; }
  backup(file);
  text = text.replace('{', `{\n    "terminal.integrated.fontFamily": "${FONT}",`);
  JSON.parse(stripJsonc(text));
  fs.writeFileSync(file, text);
  console.log('[vscode] terminal font set');
}

configureWindowsTerminal();
configureVsCode();
