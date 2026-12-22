# Shopxukal — Hướng dẫn deploy trên iNET

Cập nhật ngày 22/12/2026. Tài liệu áp dụng cho website `shopkal.ap.vn` đang triển khai trên Cloud Hosting CH-01 của iNET. Các lần cập nhật thông thường chỉ cần thực hiện mục 2 và mục 3.

## 1. Thông tin môi trường production

| Hạng mục | Giá trị |
| --- | --- |
| Website | https://shopkal.ap.vn |
| Quản trị hosting | iNET Portal → Cloud Hosting → OnePanel |
| IP hosting | `202.92.5.17` |
| Repository | `phatkal123/shopxukal` |
| Nhánh deploy | `main` |
| Thư mục mã nguồn | `~/shopxukal` |
| Thư mục backend | `~/shopxukal/backend` |
| File cấu hình ENV | `~/shopxukal/backend/.env` |
| Database mặc định | `~/shopxukal/backend/data/shopxukal.db` |
| Frontend production | `~/shopxukal/frontend/dist` |
| Document root tên miền | `~/domains/shopkal.ap.vn` |
| Reverse proxy | `~/domains/shopkal.ap.vn/.htaccess` |
| Backend nội bộ | `http://127.0.0.1:3001` |
| Quản lý tiến trình | PM2, ứng dụng `shopxukal`, một instance ở chế độ `fork` |
| Node.js | 22 LTS, tối thiểu 22.16.0, hoặc Node.js 24+ |
| Node.js hosting đã kiểm tra | v22.24.0, npm v10.9.9, NVM |
| SSL | Let's Encrypt qua OnePanel |

Express phục vụ cả frontend đã build và các API trên cùng tên miền. LiteSpeed chuyển tiếp request từ tên miền tới Express ở cổng 3001. Backend sử dụng SQLite tích hợp trong Node.js (`node:sqlite`).

## 2. Quy trình cập nhật nhanh

### 2.1. Trên MacBook — chuẩn bị và push code

Chạy tại thư mục dự án.

```bash
cd ~/Desktop/phatbui
nvm use 22
node -v
npm ci
npm run test --workspace backend
npm run build
git status --short
```

Sau khi xác nhận test và build thành công, stage các file đã thay đổi, tạo commit và push nhánh `main` lên GitHub bằng Git CLI hoặc IDE. Ví dụ khi chỉnh sửa frontend:

```bash
git add frontend/src
git commit -m "Update Shopxukal frontend"
git push origin main
```

Nếu sửa backend hoặc dependencies, stage thêm các file liên quan như `backend/src`, `backend/test`, các file `package.json` và `package-lock.json`. Kiểm tra danh sách trước khi commit. File `.env`, `backend/data`, `node_modules` và `dist` đã được Git ignore. Giữ các thông tin API Key, mật khẩu và database production trên hosting.

### 2.2. Trên hosting — mở Terminal và kiểm tra trước deploy

Đăng nhập [iNET Portal](https://portal.inet.vn) → Hosting → Đăng nhập → Tính năng nâng cao → Terminal.

```bash
source ~/.nvm/nvm.sh
nvm use 22
cd ~/shopxukal
git status --short
git branch --show-current
git rev-parse --short HEAD
pm2 status
curl -fsS http://127.0.0.1:3001/api/health
```

Ghi lại commit đang chạy để có thể quay lại khi cần. Nhánh thường là `main`. Nếu có sửa đổi file mã nguồn ngay trên hosting, kiểm tra và xử lý chúng trước khi pull. Kiểm tra backend đang `online` và API health trả về `{"status":"ok"}`. Nếu đang có đợt thanh toán lớn hoặc nhiều đơn chờ đối soát, nên chọn thời điểm ít giao dịch hơn để tránh ngắt request đang xử lý.

Sao lưu database theo mục 4 trước khi cập nhật production, đặc biệt khi có thay đổi backend hoặc schema.

### 2.3. Deploy từ GitHub

Chạy nguyên khối sau. `set -e` trong subshell sẽ dừng các bước còn lại nếu xảy ra lỗi. Build trong thư mục tạm để giữ bản frontend đang phục vụ cho đến khi bản mới hoàn tất.

```bash
(
  set -e
  source ~/.nvm/nvm.sh
  nvm use 22
  cd ~/shopxukal

  git pull --ff-only origin main
  npm ci

  build_dir=$(mktemp -d "$PWD/frontend/.deploy-build.XXXXXX")
  ROLLDOWN_WORKER_THREADS=1 TOKIO_WORKER_THREADS=1 RAYON_NUM_THREADS=1 UV_THREADPOOL_SIZE=1 \
    npm run build --workspace frontend -- --outDir "$build_dir"
  test -s "$build_dir/index.html"

  mkdir -p ~/shopxukal-backups
  chmod 700 ~/shopxukal-backups
  if [ -d frontend/dist ]; then
    mv frontend/dist "$HOME/shopxukal-backups/dist-$(date +%Y%m%d-%H%M%S)"
  fi
  mv "$build_dir" frontend/dist

  pm2 restart shopxukal
  pm2 status
  git rev-parse --short HEAD
  curl -fsS --retry 5 --retry-connrefused --retry-delay 1 \
    http://127.0.0.1:3001/api/health
  echo
)
```

Lần deploy chỉ có thay đổi backend, không đổi frontend hay dependencies, có thể bỏ qua bước `npm ci` và build sau khi đã xác nhận không có thay đổi tương ứng. Sau `git pull`, thực hiện `pm2 restart shopxukal` và kiểm tra theo mục 3.

Các biến giới hạn thread đã giải quyết lỗi build Vite trên Cloud Hosting trong lần triển khai đầu tiên. Giữ chúng khi build trên hosting. Với một đợt cập nhật nhỏ nếu chấp nhận vài giây gián đoạn frontend trong lúc build, có thể dùng lệnh đơn giản đã được kiểm chứng:

```bash
ROLLDOWN_WORKER_THREADS=1 TOKIO_WORKER_THREADS=1 RAYON_NUM_THREADS=1 UV_THREADPOOL_SIZE=1 npm run build
```

PM2 là tiến trình quản lý backend production. Khi triển khai, luôn duy trì một instance `shopxukal` ở chế độ `fork`. Backend tự phục vụ `frontend/dist`, vì vậy không cần chạy Vite dev server riêng.

## 3. Checklist kiểm tra sau deploy

### 3.1. Kiểm tra vận hành

```bash
pm2 status
pm2 logs shopxukal --lines 50 --nostream
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS https://shopkal.ap.vn/api/health
curl -sS -o /dev/null -w 'HTTP: %{http_code} %{redirect_url}\n' \
  http://shopkal.ap.vn/login
curl -sS -o /dev/null -w 'HTTPS: %{http_code}\n' \
  https://shopkal.ap.vn/login
```

- [ ] PM2 hiển thị `online`, một instance, số lần restart không liên tục tăng.
- [ ] Cả hai API health nội bộ và HTTPS trả `{"status":"ok"}`.
- [ ] HTTP chuyển hướng 301 sang HTTPS, trang `/login` qua HTTPS trả 200.
- [ ] Không có lỗi SQLite, lỗi kết nối ShipXu lặp lại hoặc lỗi khởi động trong log.
- [ ] Commit trên hosting đúng commit muốn triển khai.
- [ ] Website hiển thị ảnh, CSS và JavaScript mới. Có thể nhấn `Cmd + Shift + R` trên Mac để tải lại.
- [ ] Truy cập được website sau khi đóng Terminal OnePanel.

API health chỉ xác nhận Express đang phục vụ request. Cần kiểm tra kết nối ShipXu và nghiệp vụ tương ứng trong giao diện để xác nhận đầy đủ.

### 3.2. Kiểm tra nghiệp vụ Admin và CTV

- [ ] Admin và tài khoản CTV thử nghiệm đăng nhập, đăng xuất thành công, duy trì phiên đúng. Cookie `shopxukal_session` trên HTTPS có `Secure`, `HttpOnly`, `SameSite=Strict` (DevTools → Application → Cookies).
- [ ] Admin thấy danh mục, tổng số dư ShipXu và số dư khả dụng. Admin thấy lịch sử ShipXu theo bộ lọc.
- [ ] CTV chỉ thấy dữ liệu và số dư của chính mình, giá bán đúng cấu hình của Admin. Kiểm tra báo giá trước khi thanh toán.
- [ ] Lịch sử các đơn tồn tại trước deploy vẫn hiển thị, đúng `amount_millions`, `delivered_millions`, tiến độ, trạng thái và số tiền thực trả của CTV.
- [ ] Link xem trận đấu xuất hiện với đơn đang xử lý có mã `vnmod_match` và sử dụng đúng tham số `order_id`.
- [ ] Đơn chờ đối soát vẫn còn, khoản giữ và số dư ví không bị mất sau restart.
- [ ] Theo dõi một đơn hoàn tiền đã có trên ShipXu. Khoản hoàn được tính theo giá vốn và giá bán đã lưu tại lúc mua, cộng vào ví đúng một lần cho mỗi phần tăng của tổng hoàn.
- [ ] Nếu thay đổi luồng tạo đơn, kiểm tra bằng test/môi trường mock. Việc đặt hàng thật trên production sẽ trừ tiền và chỉ thực hiện khi chủ động có nhu cầu giao dịch.

Backend đồng bộ lịch sử mỗi 15 giây, kiểm tra lại đơn chưa kết thúc khoảng 30 giây và đơn đã kết thúc khoảng 5 phút. Nếu backend dừng, phần đối soát sẽ tiếp tục sau khi chạy lại với cùng database và API Key ShipXu.

## 4. Sao lưu dữ liệu trước deploy

SQLite sử dụng WAL. Sao lưu file database đang hoạt động bằng API backup SQLite để bao gồm dữ liệu đã commit trong WAL. Các bản sao lưu đặt ngoài document root, mã nguồn và GitHub.

```bash
(
  set -e
  source ~/.nvm/nvm.sh
  nvm use 22
  cd ~/shopxukal/backend
  umask 077
  mkdir -p ~/shopxukal-backups
  chmod 700 ~/shopxukal-backups
  BACKUP_FILE="$HOME/shopxukal-backups/shopxukal-$(date +%Y%m%d-%H%M%S).db" \
    node --env-file-if-exists=.env --input-type=module <<'NODE'
import { DatabaseSync, backup } from 'node:sqlite';
const source = new DatabaseSync(process.env.SHOPXUKAL_DB_PATH || 'data/shopxukal.db', { readOnly: true });
const destination = process.env.BACKUP_FILE;
try {
  await backup(source, destination);
} finally {
  source.close();
}
const copy = new DatabaseSync(destination, { readOnly: true });
try {
  const check = copy.prepare('PRAGMA quick_check').get().quick_check;
  if (check !== 'ok') throw new Error('Database backup failed integrity check.');
  console.log('Backup OK:', destination);
} finally {
  copy.close();
}
NODE
)
```

Định kỳ tải bản backup về nơi lưu trữ riêng. Kiểm tra dung lượng hosting bằng `du -sh ~/shopxukal-backups ~/shopxukal/backend/data` và quản lý các bản backup cũ theo nhu cầu. Các bản `dist-*` chỉ chứa frontend, giữ vài bản gần nhất để phục hồi giao diện nếu cần. Database và `.env` giúp bảo toàn lịch sử đơn, cấu hình giá CTV và số dư, nên tránh ghi đè chúng khi cập nhật mã nguồn.

## 5. Khôi phục khi deploy gặp sự cố

- Nếu `git pull`, `npm ci` hoặc build báo lỗi, dừng và đọc lỗi. Quy trình build tạm giữ bản frontend cũ tới khi build thành công. Kiểm tra API health và PM2 để biết trạng thái backend.
- Nếu build tạm thất bại, xác định thư mục `frontend/.deploy-build.*` của lần build đó và dọn bản build tạm khi không còn cần log hoặc file kết quả.
- Nếu backend mới bị lỗi, xem `pm2 logs shopxukal --lines 100 --nostream`. Kiểm tra `node -v`, `.env`, phiên bản code và lỗi SQLite.
- Nếu lỗi nằm ở code, ưu tiên tạo commit sửa lỗi hoặc revert commit lỗi trên MacBook, push `main` và deploy lại theo mục 2. Kiểm tra khả năng tương thích schema trước khi quay về phiên bản backend cũ.
- Nếu chỉ muốn khôi phục giao diện, có thể lấy lại một thư mục `dist-*` phù hợp với API hiện tại trong `~/shopxukal-backups`. Di chuyển bản frontend lỗi sang một thư mục khác và khôi phục bản trước. Reload trình duyệt và kiểm tra lại mục 3.
- Khi sự cố liên quan đến database production, giữ nguyên database hiện tại và các file WAL để xác minh. Khôi phục database từ bản cũ có thể làm mất các giao dịch hoặc khoản hoàn phát sinh sau thời điểm backup. Phải đối soát dữ liệu với ShipXu trước khi đưa database đó trở lại phục vụ.

## 6. Cài đặt lại trên hosting mới (tham khảo)

Các bước này đã được thực hiện cho hosting hiện tại. Khi deploy thông thường, sử dụng mục 2.

### 6.1. Cài Node.js và lấy mã nguồn

```bash
curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.7/install.sh | bash
source ~/.nvm/nvm.sh
nvm install 22
nvm alias default 22
node -v
npm -v

cd ~
git clone https://github.com/phatkal123/shopxukal.git
cd ~/shopxukal
npm ci
ROLLDOWN_WORKER_THREADS=1 TOKIO_WORKER_THREADS=1 RAYON_NUM_THREADS=1 UV_THREADPOOL_SIZE=1 npm run build
```

Nếu repository chuyển sang private, sử dụng Deploy Key chỉ đọc hoặc phương thức xác thực GitHub được cấp quyền.

### 6.2. Thiết lập ENV

Tạo `~/shopxukal/backend/.env` bằng `vi` trong Terminal hoặc trình chỉnh sửa file của OnePanel. Chỉ tạo/sửa khi cần cấu hình lần đầu hoặc thay đổi giá trị.

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=3001
SHIPXU_API_KEY=YOUR_API_KEY
```

Thay `YOUR_API_KEY` bằng key thật của ShipXu, không thêm tiền tố `Bearer`. Đường dẫn database mặc định đã được backend tự xác định. Nếu cấu hình `SHOPXUKAL_DB_PATH`, các công cụ seed và backup cần sử dụng cùng giá trị.

```bash
cd ~/shopxukal/backend
chmod 600 .env
node --env-file-if-exists=.env -e 'console.log("SHIPXU_API_KEY:", Boolean(process.env.SHIPXU_API_KEY?.trim()) ? "configured" : "missing")'
```

Lệnh kiểm tra chỉ báo đã có cấu hình, tránh hiển thị giá trị key. Sau khi đổi ENV, khởi động lại ứng dụng bằng `pm2 restart shopxukal`. Lưu ý khi thay key ShipXu, lịch sử đơn được liên kết với fingerprint của key lúc mua. Cần xử lý đối soát phù hợp nếu đổi thông tin xác thực khi còn đơn đang chờ hoàn tiền.

### 6.3. Database và Admin

Với hosting mới, chuyển bản sao lưu SQLite đã kiểm tra từ hosting cũ sang thư mục đã cấu hình trước khi khởi động backend. Hoặc tạo database mới nếu bắt đầu hệ thống hoàn toàn mới.

Chỉ tạo Admin ban đầu khi cần. Nhập mật khẩu tại prompt, không hiển thị ký tự. Sau đó chạy phần thứ hai.

```bash
cd ~/shopxukal
read -r -s -p "Nhap mat khau Admin: " ADMIN_PASSWORD
echo
```

```bash
export ADMIN_PASSWORD
npm run seed:admin --workspace backend -- administrator
unset ADMIN_PASSWORD
```

Kết quả mong đợi là `Đã tạo Admin administrator.`. Mật khẩu dài ít nhất 8 ký tự. Script seed bảo toàn tài khoản đã tồn tại và không tự thay mật khẩu tài khoản cũ. Các lần deploy sau không cần seed lại. Admin có thể đăng nhập sau khi tạo mà không cần restart backend.

Nếu quên mật khẩu Admin, có thể đặt lại ngay trên hosting với quyền truy cập Terminal. Mật khẩu mới được hash bằng logic hiện tại của ứng dụng, đồng thời thu hồi các session cũ. Thực hiện hai khối sau lần lượt để Terminal nhận mật khẩu.

```bash
cd ~/shopxukal/backend
unset ADMIN_PASSWORD
until [ "${#ADMIN_PASSWORD}" -ge 8 ]; do
  read -r -s -p "Nhap mat khau Admin moi: " ADMIN_PASSWORD || break
  echo
done
```

```bash
export ADMIN_PASSWORD
node --env-file-if-exists=.env --input-type=module <<'NODE'
import { openDatabase } from './src/db.js';
import { hashPassword } from './src/auth.js';
const password = process.env.ADMIN_PASSWORD;
if (!password || password.length < 8 || password.length > 256) {
  throw new Error('Mat khau khong hop le.');
}
const db = openDatabase();
try {
  const hash = await hashPassword(password);
  db.transaction(() => {
    const result = db.prepare("UPDATE users SET password_hash = ? WHERE username = 'administrator' AND role = 'ADMIN'").run(hash);
    if (!result.changes) throw new Error('Khong tim thay tai khoan Admin.');
    db.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username = 'administrator' AND role = 'ADMIN')").run();
  })();
  console.log('Da dat lai mat khau Admin.');
} finally {
  db.close();
}
NODE
unset ADMIN_PASSWORD
```

Đăng nhập lại bằng mật khẩu mới qua HTTPS. Việc đặt lại mật khẩu không cần restart PM2.

### 6.4. Khởi động backend bằng PM2

```bash
source ~/.nvm/nvm.sh
nvm use 22
npm install -g pm2
cd ~/shopxukal/backend
pm2 start src/index.js --name shopxukal --node-args="--env-file-if-exists=.env"
pm2 save
pm2 status
curl -fsS http://127.0.0.1:3001/api/health
```

Nếu đã chạy `npm start` thủ công, dừng tiến trình đó bằng `Ctrl + C` trước khi start PM2 để tránh trùng cổng. Nếu PM2 đã quản lý ứng dụng, dùng `pm2 restart shopxukal`.

PM2 giữ tiến trình chạy nền khi đóng Terminal và có thể tự restart ứng dụng bị lỗi khi daemon PM2 vẫn chạy. Trên Shared Hosting, `pm2 save` lưu cấu hình phục hồi, việc tự chạy lại sau khi máy chủ reboot cần iNET hỗ trợ. Khi cần phục hồi thủ công sau reboot, kiểm tra `pm2 status` và cổng 3001 trước, rồi dùng `pm2 resurrect` nếu ứng dụng chưa chạy. Kiểm tra API health và lịch sử đã đồng bộ sau đó. MacBook không cần bật để website hoạt động.

### 6.5. Tên miền, DNS và SSL

Trong OnePanel → Quản lý Website → Tên miền, thêm Addon Domain `shopkal.ap.vn` (hoặc tên miền mới tương ứng), chọn IP hosting và giữ các mục FTP, WordPress, Database tắt. Tạo hai bản ghi DNS ở iNET Portal → Tên miền → Bản ghi.

| Tên | Loại | Nội dung | TTL |
| --- | --- | --- | --- |
| `@` | A | `202.92.5.17` | 300 giây |
| `www` | CNAME | `shopkal.ap.vn` | 300 giây |

Vào OnePanel → SSL Certificates → Thêm SSL, chọn Let's Encrypt cho tên miền. Chờ nhiệm vụ tự động hoàn tất, sau đó kiểm tra HTTPS trên trình duyệt hoặc `curl`. iNET hỗ trợ tự gia hạn chứng chỉ qua OnePanel.

Cấu hình `.htaccess` tại document root của tên miền, không phải thư mục backend. Nội dung đang sử dụng sau khi OnePanel cấp SSL:

```apache
RewriteEngine On
RewriteRule ^\.well-known/acme-challenge/ - [L]

## ONEPANEL Force HTTPS by SSL installation
RewriteEngine On
RewriteCond %{HTTPS} !=on
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301,NE]
Header always set Content-Security-Policy "upgrade-insecure-requests;"
## ONEPANEL Force HTTPS by SSL installation end

RewriteRule ^(.*)$ http://127.0.0.1:3001/$1 [P,L]
```

Giữ rule xử lý ACME ở đầu file, phần chuyển hướng HTTPS trước rule proxy. Nếu đang chờ cấp SSL lần đầu, có thể chỉ cấu hình ACME và proxy để xác minh health, thêm hoặc sắp xếp lại block HTTPS sau khi chứng chỉ hợp lệ. Các lần deploy code không cần sửa DNS, SSL hoặc `.htaccess`.

## 7. Xử lý lỗi thường gặp

| Hiện tượng | Xử lý |
| --- | --- |
| `node: command not found` / `npm: command not found` | Chạy `source ~/.nvm/nvm.sh` và `nvm use 22`. |
| `GLIBC_2.29 not found`, lỗi Python `node-gyp`, `better-sqlite3` | Dùng code mới có `node:sqlite` và lockfile đã bỏ `better-sqlite3`. Xác nhận Node.js 22.16+ rồi `npm ci`. |
| `ExperimentalWarning: SQLite is an experimental feature` | Đây là cảnh báo của Node.js 22. Kiểm tra API health và log lỗi khác. |
| Vite báo `OS can't spawn worker thread` | Dừng build lỗi, chạy lại với bốn biến giới hạn thread trong mục 2. |
| `nano: command not found` | Dùng `vi` (nhấn `i` để sửa, `Esc` → `:wq` để lưu) hoặc File Manager. |
| `EADDRINUSE` tại cổng 3001 | Kiểm tra PM2 và tiến trình `npm start` cũ. Chỉ chạy một backend. |
| `ERR_CONNECTION_REFUSED` khi mở `127.0.0.1:3001` trên MacBook | Đây là địa chỉ loopback của thiết bị đang truy cập. Sử dụng tên miền HTTPS, hoặc kiểm tra backend từ Terminal hosting. |
| HTTP 400 khi tải ảnh | Kiểm tra tên file ảnh có dấu cách hoặc Unicode. Sử dụng tên ASCII, ví dụ `xu-large.png`, và cập nhật import trước khi build. |
| HTTP 404 khi gọi API đã tồn tại | Kiểm tra đúng commit trên hosting, log PM2, restart backend mới và cấu hình proxy. |
| HTTP 500/502/503 từ tên miền | Kiểm tra PM2 và `curl http://127.0.0.1:3001/api/health` ngay trên hosting. Nếu health nội bộ OK, kiểm tra `.htaccess`, DNS và giới hạn reverse proxy của iNET. |
| SSL `Waiting for DNS` | Kiểm tra bản ghi A, CNAME và nameserver. Giữ lại nhiệm vụ tự động, chờ cache DNS hết hạn. Nếu kéo dài, gửi yêu cầu iNET kiểm tra DNS và cấp SSL. |
| HTTP vẫn truy cập trực tiếp sau cấp SSL | Kiểm tra block OnePanel Force HTTPS đứng trước rule proxy `[P,L]`. |
| Không lấy được dữ liệu ShipXu | Kiểm tra `.env`, key đã được load, log `[ShipXu]` và API mẹ. Khởi động lại PM2 sau khi thay đổi ENV. |
| Lịch sử hoặc hoàn tiền chưa cập nhật | Kiểm tra `pm2 status`, log `[ShipXu history]`, API mẹ, key đang sử dụng và chờ chu kỳ đối soát. Tránh cộng bù thủ công khi khoản tiền đang chờ đồng bộ. |
| `Everything up-to-date` dù vừa sửa code | Kiểm tra `git status`, stage, commit và push đúng nhánh `main` trên MacBook. Kiểm tra commit từ GitHub trước khi pull. |

Kiểm tra DNS khi cần:

```bash
dig @hoian.vclouddns.com shopkal.ap.vn A +short
dig @danang.vclouddns.com shopkal.ap.vn A +short
dig @1.1.1.1 shopkal.ap.vn A +short
dig @8.8.8.8 shopkal.ap.vn A +short
```

Khi DNS đang cập nhật, có thể kiểm tra riêng virtual host bằng `curl --resolve`, vẫn thực hiện xác minh chứng chỉ TLS bình thường:

```bash
curl -fsS --resolve shopkal.ap.vn:443:202.92.5.17 https://shopkal.ap.vn/api/health
```

## 8. Tài liệu tham khảo

- [OnePanel — Terminal](https://developers.inet.vn/docs/onepanel/terminal)
- [OnePanel — Tên miền](https://developers.inet.vn/docs/onepanel/ten-mien)
- [iNET — Quản lý DNS](https://developers.inet.vn/docs/oneportal/quan-ly-ban-ghi-dns)
- [OnePanel — SSL Certificates](https://developers.inet.vn/docs/onepanel/ssl-certificates)
- [LiteSpeed — Rewrite Rule Proxy](https://docs.litespeedtech.com/lsws/cp/cpanel/rewrite-proxy/)
- [PM2 — Startup Script](https://pm2.keymetrics.io/docs/usage/startup/)
- [Node.js 22 — SQLite](https://nodejs.org/download/release/v22.21.1/docs/api/sqlite.html)
