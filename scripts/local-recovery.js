// Run only on the local machine, with the PGlite server stopped.
const {stateDir} = require('../lib/storage');
const {openDatabase} = require('../lib/database');
const {issue} = require('../lib/recovery');
async function main() {
  if (process.env.DATABASE_URL || !process.argv[2] || !require('node:fs').existsSync(require('node:path').join(stateDir,'postgres','PG_VERSION')))
    throw Error('Cần database PGlite đã tạo và tên đăng nhập.');
  const db = await openDatabase(stateDir, null);
  try {
    const user = await db.find(process.argv[2],null);
    if (!user?.passwordHash) throw Error('Không có tài khoản dùng mật khẩu này.');
    const token = await issue(db,user.id);
    if (!token) throw Error('Vui lòng chờ một phút trước khi yêu cầu lại.');
    console.log('Chỉ mở trên máy này trong vòng 15 phút. Không chia sẻ liên kết.');
    console.log('http://localhost:' + (process.env.PORT || 3000) + '/#reset=' + token);
  } finally { await db.close(); }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
