# Shopxukal

Dự án JavaScript gồm React (Vite) và Node.js (Express).

## Cài đặt và phát triển

Yêu cầu Node.js 22.16+ (dòng 22 LTS) hoặc 24+ và npm. Backend sử dụng SQLite tích hợp trong Node.js (`node:sqlite`).

```bash
nvm use
npm install
npm run dev
```

- Frontend: http://localhost:5173
- Backend: http://127.0.0.1:3001
- API kiểm tra kết nối: http://127.0.0.1:3001/api/health

Vite chuyển tiếp các request `/api` tới backend trong môi trường phát triển.

### Database và đăng nhập

Backend tự khởi tạo SQLite tại `backend/data/shopxukal.db` khi chạy lần đầu. Database gồm `users`, `user_server_prices`, `user_server_packages`, `wallets`, `orders`, `payment_sessions`, `wallet_transactions` và `sessions`.

Tạo Admin ban đầu bằng script `npm run seed:admin --workspace backend -- administrator`. Script đọc mật khẩu từ biến `ADMIN_PASSWORD` hoặc stdin và lưu bản hash scrypt trong SQLite. Tài khoản hiện có được bảo toàn khi chạy lại script.

Vào `/login` để đăng nhập. Phiên đăng nhập sử dụng cookie HttpOnly có thời hạn và được thu hồi khi đăng xuất. Admin tạo tài khoản trong mục Cộng tác viên, cấu hình giá bán từng máy chủ từ danh mục và báo giá ShipXu, cùng số dư ban đầu nếu có. CTV đăng nhập bằng tài khoản được cấp, xem giá và lịch sử của mình. API quản lý người dùng và profile ShipXu chỉ dành cho Admin.

### Kết nối ShipXu

Sao chép `backend/.env.example` thành `backend/.env` nếu chưa có file này, sau đó thiết lập `SHIPXU_API_KEY` bằng API Key của website mẹ (không kèm tiền tố `Bearer`). Khởi động lại backend sau khi thay đổi ENV.

Frontend lấy danh mục qua `GET /api/catalog`. Backend gọi API ShipXu với `action=catalog` và tự thêm Bearer token từ ENV. Request kèm `for_child=1` đã được kiểm tra và trả về HTTP 401 (`login_required`) dù sử dụng API Key hợp lệ.

Frontend lấy báo giá khi chọn server/gói qua `GET /api/quote?server_id=1&amount_millions=4&mode=standard`. Backend chuyển tiếp yêu cầu đến ShipXu với cùng Bearer token. Admin nhận giá gốc từ `quote.total_vnd`. Với CTV, backend tính tổng giá bán bằng `quote.total_vnd + markup_per_unit × amount_millions`. Chênh lệch theo đơn vị được giữ nguyên khi giá mẹ tăng hoặc giảm. Danh mục và báo giá CTV được cập nhật định kỳ 30 giây khi mở trang tạo đơn.

Trang tạo đơn tải năng lực của máy chủ đang chọn qua `GET /api/capacity?server_id=1` và cập nhật mỗi 30 giây. Backend dùng `action=capacity` với API Key ShipXu và đọc `capacity.Remaining_threads`, `capacity.Remaining_devices`, `capacity.running` cùng `updated_at` và `stale`. Khi website mẹ từ chối xác thực, máy chủ 1 và 2 dùng `action=public_capacity` để lấy số luồng còn trống và thông tin hàng chờ nếu có. Thẻ máy chủ đang chọn hiển thị số luồng, số thiết bị trống và số đang chạy khi có dữ liệu; nếu hết luồng, hiển thị hàng chờ khi có thông tin.

Khi ShipXu gặp lỗi, giao diện hiển thị thông báo theo API và nhóm lỗi (giới hạn request, xác thực, dữ liệu không hợp lệ, máy chủ gián đoạn, timeout hoặc lỗi kết nối). Terminal backend ghi `[ShipXu]` cùng tên API, mã lỗi, HTTP status từ mẹ và thời gian phản hồi. Nếu yêu cầu tạo đơn đã gửi nhưng kết quả chưa xác định, giữ nguyên khoản giữ và dùng lại khóa giao dịch khi thử lại.

### Xác nhận giá và gói bán

- `user_server_prices.markup_per_unit` lưu chênh lệch từng CTV và máy chủ. `price_per_unit` lưu mức giá tại lần xác nhận để tham chiếu.
- `user_server_packages` lưu gói đã được Admin xác nhận theo tài khoản, server, mode, đơn vị tính và số lượng. Server hoặc gói mới hiển thị giá gốc với trạng thái Chưa cấu hình giá; CTV chỉ được thanh toán sau khi Admin lưu giá và xác nhận các gói đang hiển thị. Backend kiểm tra lại danh mục và báo giá khi lưu cấu hình và tạo đơn.
- Tài khoản tạo trước migration giữ giá cố định cũ để Admin tham chiếu. Admin vào Cộng tác viên → Sửa giá bán → Lưu giá và xác nhận gói để xác định chênh lệch từ báo giá hiện tại. Trước khi xác nhận, các gói của quy tắc cũ chưa được mở bán.

### Tạo đơn và chống thanh toán trùng

- `GET /api/profile` gọi `https://shipxu.com/api/profile.php` với Bearer token và chuẩn hóa `data[0].money` thành số tiền VNĐ của tài khoản ShipXu.
- `GET /api/wallet` trả số dư web mẹ (`accountBalance`), số dư Admin khả dụng (`balance`) và các đơn chờ đối soát cho Admin. Với CTV, trả ví SQLite, đơn chờ đối soát và `history` gồm lịch sử ShipXu đã đồng bộ của CTV. Số dư Admin khả dụng trừ tổng số dư CTV và khoản giữ đơn Admin khỏi số dư mẹ, đồng thời giới hạn theo giá vốn đang giữ. Backend kiểm tra lại hạn mức khi cấp số dư ban đầu hoặc Admin đặt đơn. Số dư được kiểm tra lại trước khi tạo đơn và làm mới sau khi nhận kết quả thanh toán.
- `GET /api/orders/history?limit=10` dành cho Admin, lấy lịch sử đơn trực tiếp từ ShipXu bằng `action=history`. Hỗ trợ `limit` (5, 10, 50, 100), `status`, `code` (tiền tố mã đơn) và `before` (lấy từ `next_cursor`). Trang lịch sử Admin hiển thị thông tin đơn và ví ShipXu, đồng thời hiển thị các giao dịch nội bộ đang chờ đối soát.
- `POST /api/orders` nhận header `Idempotency-Key` là UUID v4 do frontend sinh một lần cho mỗi giao dịch. Trường `total_vnd` trong yêu cầu này là giá bán người dùng đã xác nhận. Backend chuyển UUID sang `request_key` gồm 32 ký tự hex và gửi `total_vnd` bằng giá vốn lấy từ báo giá ShipXu khi gọi API `create`.
- Đơn trả về `status=pending`, `payment_state=held` được ghi nhận ngay vào lịch sử với trạng thái **Hàng chờ**, vị trí `queue_position` và thời gian `cancel_ready_in`. Ví CTV trừ giá bán đã xác nhận để dành tiền cho đơn. Backend theo dõi trạng thái mẹ kể cả khi người dùng rời trang. Sau khi ShipXu xác nhận trả khoản giữ hoặc hoàn tiền, ví CTV được hoàn theo giá bán gốc, tối đa một lần cho mỗi mức hoàn tiền lũy kế.
- `POST /api/orders/:code/cancel` kiểm tra quyền truy cập đơn và trạng thái `can_cancel`, `cancel_ready_in` mới nhất từ ShipXu trước khi gọi `POST action=cancel` với `order_code`. Backend đọc lại lịch sử mẹ để xác nhận kết quả, cập nhật ví sau khi khoản giữ được trả hoặc hoàn tiền được xác nhận.
- `POST /api/orders/:key/retry` sử dụng lại đúng khóa và dữ liệu giao dịch đã lưu. Khi kết quả chưa xác định, backend tiếp tục giữ tiền và trả trạng thái chờ đối soát.
- Khóa giao dịch, khoản giữ và lịch sử thanh toán được lưu trong bảng `orders` của SQLite. Dữ liệu cũ từ `backend/data/orders.json` được chuyển vào database khi khởi động nếu có. Đơn CTV lưu `cost_vnd` và `sale_vnd`; ví CTV giữ và trừ giá bán một lần, API mẹ nhận giá vốn từ báo giá gốc.
- Backend định kỳ đồng bộ đơn CTV theo `external_order_code` từ ShipXu và lưu bản phản hồi vào `shipxu_order_history`. Đơn đang xử lý được kiểm tra lại sau khoảng 30 giây; đơn đã kết thúc được kiểm tra lại sau khoảng 5 phút. Trang lịch sử CTV và chi tiết lịch sử mua của Admin dùng dữ liệu này, hiển thị giá bán tại thời điểm mua, số lượng đã giao, số tiền hoàn và số tiền thực trả.
- Khi ShipXu xác nhận hoàn tiền (`refund_pending=false`), số tiền hoàn CTV được tính theo `round(refunded_vnd × sale_vnd / cost_vnd)`. Backend cộng phần tăng so với tổng REFUND đã ghi nhận, cập nhật ví và sổ cái trong cùng một giao dịch SQLite. Đơn thất bại có trạng thái thanh toán `released` đã được trừ tiền tại ví CTV được hoàn lại toàn bộ. Cơ chế hoạt động khi CTV không đăng nhập, miễn là backend đang chạy.
- Luồng tích hợp sử dụng một tài khoản ShipXu với backend chạy một tiến trình trên loopback. Admin nhấn vào dòng CTV để xem lịch sử mua, cộng/trừ tiền, sửa giá bán từng máy chủ hoặc xóa tài khoản. Giá mới được kiểm tra theo báo giá gốc và áp dụng cho lần mua tiếp theo. Cộng tiền kiểm tra lại số dư Admin; trừ tiền và xóa thu hồi số dư nội bộ, ghi sổ cái. Xóa thu hồi phiên đăng nhập và lưu lịch sử qua bộ lọc Đã xóa.
- Bảng `payment_sessions` lưu phiên thanh toán CTV từ lúc nhận yêu cầu đến khi xử lý xong. Admin bị từ chối thao tác nếu phiên còn hoạt động hoặc đơn còn giữ tiền/chờ đối soát. Khi backend khởi động lại, các dấu phiên tạm được dọn; đơn chưa xác định kết quả trong `orders` tiếp tục khóa thao tác đến khi đối soát thành công.
- Admin chỉ có thể xóa CTV sau khi các đơn đã được đồng bộ đến trạng thái kết thúc và khoản hoàn tiền tương ứng đã được ghi nhận vào ví.

## Build và chạy production

```bash
npm run build
npm start
```

Express phục vụ giao diện đã build cùng API tại http://127.0.0.1:3001.

## Cấu trúc

```text
frontend/        React UI
backend/         Express API
package.json     npm workspaces và lệnh chạy chung
```
