// One-time, local-only export. The generated SQL contains private account data.
// Keep it under backups/ (ignored by Git) and remove it after a verified migration.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const tables = [
  'users', 'sessions', 'blocked_contacts', 'reports', 'explore_reports',
  'explore_demo_reports', 'explore_confirmations', 'report_submissions',
  'requests', 'request_tow_details', 'service_providers',
  'request_assignments', 'notifications', 'report_status_history'
];
const binaryColumns = new Set(['explore_reports.public_photo']);
const php = String.raw`
$pdo = new PDO(
    'mysql:host=' . getenv('BALLAGH_DB_HOST') . ';port=' . getenv('BALLAGH_DB_PORT') .
    ';dbname=' . getenv('BALLAGH_DB_NAME') . ';charset=utf8mb4',
    getenv('BALLAGH_DB_USER'), getenv('BALLAGH_DB_PASSWORD'),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);
$table = $argv[1];
if (!preg_match('/^[a-z_]+$/D', $table)) exit(2);
$columns = $pdo->query('SHOW COLUMNS FROM ' . $table)->fetchAll();
$blob = $table === 'explore_reports' ? 'HEX(public_photo) AS public_photo' : null;
$names = array_column($columns, 'Field');
$select = implode(',', array_map(static function ($name) use ($blob) {
    return $name === 'public_photo' && $blob ? $blob : $name;
}, $names));
echo json_encode($pdo->query('SELECT ' . $select . ' FROM ' . $table)->fetchAll(), JSON_THROW_ON_ERROR);
`;

function literal(value, binary) {
  if (value === null) return 'NULL';
  if (binary) return value === '' ? 'NULL' : `X'${value}'`;
  if (typeof value === 'number') return String(value);
  const text = String(value);
  if (Buffer.byteLength(text, 'utf8') > 1_900_000) {
    throw new Error('A value exceeds the D1 2 MB row limit. Move media to object storage first.');
  }
  return `'${text.replaceAll("'", "''")}'`;
}

const statements = ['PRAGMA foreign_keys=OFF;'];
const counts = {};
for (const table of tables) {
  const json = execFileSync('docker', ['exec', 'ballagh-web-1', 'php', '-r', php, table], {
    cwd: root, maxBuffer: 32 * 1024 * 1024
  }).toString('utf8');
  const rows = JSON.parse(json);
  counts[table] = rows.length;
  for (const row of rows) {
    const columns = Object.keys(row);
    const values = columns.map(column => literal(row[column], binaryColumns.has(`${table}.${column}`)));
    statements.push(`INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(',')}) VALUES (${values.join(',')});`);
  }
}
statements.push('PRAGMA foreign_keys=ON;');
const backupDir = path.join(root, 'backups');
mkdirSync(backupDir, {recursive: true});
const destination = path.join(backupDir, 'ballagh-d1-staging-import.sql');
writeFileSync(destination, statements.join('\n') + '\n', {mode: 0o600});
console.log(JSON.stringify({destination, counts}));
