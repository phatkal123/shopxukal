# PRD — Reseller Platform

| Thuộc tính | Giá trị |
| --- | --- |
| Phiên bản | 0.2.1 |
| Trạng thái | **Draft** — chờ xác nhận các mục TBD |
| Product Owner | Chưa xác định |
| Ngày | 21/12/2026 |
| Đường dẫn dự kiến | `frontend/document/PRD.md` |

## Mục lục

- [1. Tổng quan và mục tiêu](#1-tổng-quan-và-mục-tiêu)
- [2. Phạm vi](#2-phạm-vi)
- [3. Vai trò và phân quyền](#3-vai-trò-và-phân-quyền)
- [4. Yêu cầu chức năng](#4-yêu-cầu-chức-năng)
- [5. Quy tắc nghiệp vụ và giá](#5-quy-tắc-nghiệp-vụ-và-giá)
- [6. Quản lý số dư](#6-quản-lý-số-dư)
- [7. Luồng đặt hàng](#7-luồng-đặt-hàng)
- [8. Lịch sử và dữ liệu nghiệp vụ](#8-lịch-sử-và-dữ-liệu-nghiệp-vụ)
- [9. Dashboard Admin](#9-dashboard-admin)
- [10. Tích hợp API mẹ](#10-tích-hợp-api-mẹ)
- [11. Yêu cầu phi chức năng (đề xuất cần xác nhận)](#11-yêu-cầu-phi-chức-năng-đề-xuất-cần-xác-nhận)
- [12. Acceptance Criteria](#12-acceptance-criteria)
- [13. Câu hỏi mở và điều kiện triển khai](#13-câu-hỏi-mở-và-điều-kiện-triển-khai)
- [14. Tiêu chí hoàn thành và quản trị thay đổi](#14-tiêu-chí-hoàn-thành-và-quản-trị-thay-đổi)
- [15. Lịch sử phiên bản](#15-lịch-sử-phiên-bản)

## 1. Tổng quan và mục tiêu

Website con tích hợp API website mẹ để hiển thị sản phẩm, giá hiện hành và tạo đơn hàng.

- **Admin** quản lý tài khoản, phân bổ số dư và theo dõi giao dịch.
- **CTV** là loại tài khoản con duy nhất, mua theo giá gốc hiện tại cộng chênh lệch riêng do Admin thiết lập trên từng máy chủ.

### 1.1. Mục tiêu sản phẩm

- Ghi nhận lợi nhuận gộp từ chênh lệch giá CTV.
- Đảm bảo tính chính xác của số dư.
- Đảm bảo khả năng đối soát.

## 2. Phạm vi

### 2.1. Trong phạm vi

- Đăng nhập, quản lý tài khoản, phân quyền và profile.
- Danh mục và giá thời gian thực.
- Phân bổ, thu hồi số dư và tạm giữ tiền.
- Mua hàng và lịch sử giao dịch.
- Dashboard Admin.
- Tích hợp API mẹ.

### 2.2. Ngoài phạm vi phiên bản này

- Tự đăng ký.
- CTV tự đổi mật khẩu.
- Nạp tiền tự động tại web con.
- Rút lợi nhuận.

Không giả định các chức năng khác như hủy đơn đã thành công hoặc hoàn tiền theo yêu cầu khách hàng.

## 3. Vai trò và phân quyền

| Chức năng | Admin | CTV |
| --- | --- | --- |
| Đăng nhập, xem profile cá nhân | Có | Có |
| Tự đăng ký | Không | Không |
| Tạo tài khoản CTV và cấu hình giá theo máy chủ | Có | Không |
| Sửa giá bán theo máy chủ của CTV | Có | Không |
| Reset mật khẩu tài khoản con | Có | Không |
| Đổi mật khẩu cá nhân | Có | Không |
| Khóa/mở khóa tài khoản con | Có | Không |
| Cộng/trừ số dư tài khoản con | Có | Không |
| Xóa tài khoản CTV | Có | Không |
| Xem số dư web mẹ | Có | Không |
| Xem số dư cá nhân tại web con | Không áp dụng | Có |
| Xem sản phẩm, giá để mua | Giá gốc | Giá đã thiết lập |
| Tạo đơn hàng | Có | Có |
| Xem đơn hàng và lịch sử mua hàng | Toàn hệ thống | Của mình |
| Xem lịch sử giao dịch | Toàn hệ thống | **TBD:** quyền xem lịch sử ví |
| Dashboard thống kê | Có | Không |

## 4. Yêu cầu chức năng

| ID | Yêu cầu | Tiêu chí chính |
| --- | --- | --- |
| FR-001 | Đăng nhập | Tài khoản hợp lệ và không bị khóa được truy cập đúng vai trò |
| FR-002 | Tạo tài khoản con | Admin tạo CTV với username, mật khẩu, số dư ban đầu (tùy chọn) và giá bán từng máy chủ đang mở; không có luồng tự đăng ký |
| FR-003 | Quản lý mật khẩu | Admin đổi mật khẩu của mình và reset mật khẩu tài khoản con |
| FR-004 | Khóa/mở khóa | Admin thay đổi trạng thái tài khoản con; tài khoản khóa không được mua hàng |
| FR-005 | Profile | Mỗi người dùng xem thông tin cá nhân |
| FR-006 | Đồng bộ số dư mẹ | Admin xem số dư thực tế từ API mẹ, không nhập tay thay thế dữ liệu API |
| FR-007 | Phân bổ số dư | Admin cộng tiền cho tài khoản con sau khi nhận tiền và nạp tiền thủ công tại mẹ |
| FR-008 | Thu hồi số dư | Admin được trừ số dư tài khoản con; lưu lịch sử đầy đủ |
| FR-009 | Xem số dư | CTV xem số dư của chính mình |
| FR-010 | Danh mục và giá | Lấy danh mục qua API `catalog`. Khi người dùng chọn hoặc thay đổi server, loại đơn và gói xu, gọi API `quote` để tự động tính tổng giá gốc và hiển thị giá theo tài khoản |
| FR-011 | Đặt hàng | CTV chọn loại đơn, xác nhận mua, kiểm tra lại giá, tạm giữ tiền và gọi API `create` với `total_vnd` khớp báo giá gốc (`quote.total_vnd`) |
| FR-012 | Xử lý kết quả | Thành công: trừ tiền chính thức; thất bại xác định: giải phóng tiền giữ; nếu đã trừ thì hoàn tiền |
| FR-013 | Lịch sử đơn hàng | Admin xem toàn bộ; CTV chỉ xem đơn của mình |
| FR-014 | Lịch sử giao dịch | Lưu đầy đủ biến động số dư và kết quả giao dịch; Admin có quyền xem toàn bộ |
| FR-015 | Dashboard | Admin xem thống kê và biểu đồ, bao gồm chênh lệch giá; không yêu cầu rút lợi nhuận |
| FR-016 | Giá thay đổi | Kiểm tra lại giá bán của tài khoản và giá vốn mẹ; CTV chỉ mua khi giá bán đã xác nhận còn hiệu lực và đủ bù giá vốn |
| FR-017 | Xóa tài khoản CTV | Thu hồi toàn bộ số dư còn lại về Admin, thu hồi phiên đăng nhập và lưu lịch sử mua để tra cứu qua bộ lọc Đã xóa |
| FR-018 | Phiên giao dịch | Ghi dấu phiên thanh toán trong DB ngay khi nhận yêu cầu; từ chối cộng tiền, trừ tiền hoặc xóa khi CTV đang giao dịch hoặc chờ đối soát |
| FR-019 | Chi tiết CTV | Nhấn vào dòng tài khoản để xem lịch sử mua riêng, số dư, trạng thái và thao tác quản lý |
| FR-020 | Cập nhật giá bán | Admin sửa giá từng máy chủ đang nhận đơn theo báo giá gốc hiện tại. Giá mới áp dụng cho các đơn tiếp theo của CTV; giá và tổng tiền của đơn cũ được lưu nguyên theo lịch sử |

## 5. Quy tắc nghiệp vụ và giá

| ID | Quy tắc | Trạng thái |
| --- | --- | --- |
| BR-001 | Chỉ Admin tạo tài khoản con | Xác nhận |
| BR-002 | Admin xem giá gốc từ API `quote` | Xác nhận |
| BR-003 | Admin thiết lập chênh lệch không âm theo đơn vị riêng cho mỗi CTV và máy chủ | Xác nhận |
| BR-004 | API tạo đơn mẹ nhận `total_vnd` bằng chính xác `quote.total_vnd` (giá gốc tại mẹ). Giá bán theo tài khoản được dùng để tính số tiền trừ tại web con | Xác nhận |
| BR-005 | Danh mục và giá vốn đồng bộ thời gian thực; từ chối khi giá bán đã xác nhận thay đổi hoặc không đủ bù giá vốn | Xác nhận |
| BR-006 | Tạm giữ số dư trước khi gửi đơn; chỉ trừ chính thức khi mẹ xác nhận thành công | Xác nhận |
| BR-007 | Thất bại xác định phải giải phóng khoản giữ hoặc hoàn khoản đã trừ, không hoàn hai lần | Xác nhận; chống hoàn trùng là đề xuất kỹ thuật |
| BR-008 | Admin nhận tiền trực tiếp, nạp thủ công tại mẹ rồi phân bổ nội bộ | Xác nhận |
| BR-009 | Admin được thu hồi số dư và phải lưu lịch sử | Xác nhận |
| BR-010 | CTV chỉ truy cập dữ liệu cá nhân | Xác nhận |
| BR-011 | Lợi nhuận chỉ thống kê, không có chức năng rút | Xác nhận |
| BR-012 | Không phân bổ vượt số dư Admin khả dụng, không chi tiêu vượt số dư và không thu hồi phần đang giữ | Xác nhận |
| BR-013 | Cộng/trừ tiền và xóa CTV phải kiểm tra phiên giao dịch và khoản giữ trong DB. Mỗi khoản cộng/trừ có khóa chống trùng và được ghi vào sổ cái | Xác nhận |
| BR-014 | Sửa giá bán CTV chỉ thực hiện khi tài khoản không giao dịch hoặc chờ đối soát; giá bán mới phải đáp ứng báo giá mẹ hiện tại | Xác nhận |
| BR-015 | Server hoặc gói mới phải được Admin xác nhận theo từng CTV trước khi mở bán, giá mặc định được lấy từ Quote gốc | Xác nhận |

### 5.1. Công thức

| Chỉ số | Công thức |
| --- | --- |
| Giá bán CTV | `quote.total_vnd` + `markup_per_unit` × số lượng gói |
| Giá vốn | `quote.total_vnd` từ API mẹ |
| Chênh lệch gộp đơn thành công | Số tiền thực thu từ tài khoản con − giá vốn thực tế tại mẹ |

- Không đồng nhất chênh lệch gộp với lợi nhuận ròng nếu có phí khác.

### 5.2. Ví dụ minh họa

Ví dụ Server 1 có giá gốc 3.685đ/M, Admin đặt giá bán 4.000đ/M cho một CTV.

| Khoản tiền cho gói 4M | VNĐ |
| --- | ---: |
| Giá vốn gửi đến ShipXu | 14.740 |
| Giá bán trừ từ ví CTV | 16.000 |
| Chênh lệch gộp | 1.260 |

Backend lưu chênh lệch `markup_per_unit` theo cặp `user_id`, `server_id` trong bảng `user_server_prices`. Khi giá gốc 3.685đ/M tăng lên 5.000đ/M, chênh lệch 315đ/M được giữ nguyên và đơn giá mới là 5.315đ/M. Tổng giá bán lấy tổng báo giá gốc cộng chênh lệch nhân số lượng.

Bảng `user_server_packages` lưu xác nhận của Admin theo CTV, server, mode, đơn vị và số lượng gói. Gói hoặc server chưa được xác nhận hiển thị giá gốc mặc định với trạng thái Chưa cấu hình giá và bị khóa thanh toán. Admin xem danh sách gói mới, nhập giá bán và lưu để xác nhận đúng danh sách hiện tại. Backend kiểm tra lại Catalog và Quote; yêu cầu cũ bị từ chối nếu danh mục hoặc giá gốc đã thay đổi trong lúc sửa.

Các giá cố định được tạo trước migration được giữ làm giá tham chiếu. Admin cần mở Sửa giá bán, xác nhận chênh lệch từ báo giá hiện hành và xác nhận các gói trước khi mở bán lại. Các đơn đã mua vẫn sử dụng giá vốn và giá bán tại thời điểm thanh toán. Giá chỉ được cập nhật khi CTV không đang giao dịch hoặc chờ đối soát.

## 6. Quản lý số dư

### 6.1. Các loại số dư

- **Số dư mẹ** — nguồn tiền thực, lấy từ API.
- **Số dư nội bộ của từng tài khoản con** — quyền chi tiêu được Admin phân bổ.

Cộng/trừ nội bộ không mặc nhiên tạo giao dịch nạp/rút ở mẹ.

### 6.2. Mô hình số dư

Admin thấy hai số dư trên giao diện.

- **Số dư web mẹ** lấy trực tiếp từ Profile API.
- **Số dư Admin khả dụng** = số dư mẹ − tổng số dư sổ cái CTV − các khoản giá vốn đang giữ cho đơn Admin, giới hạn tối thiểu bằng 0 và tối đa bằng số dư khả dụng thực tế tại mẹ sau các khoản giữ giá vốn.

Số dư sổ cái CTV bao gồm phần đang giữ tiền cho đơn CTV. Số dư CTV có thể chi tiêu bằng số dư sổ cái trừ khoản giữ. Khi phân bổ số dư ban đầu cho CTV hoặc Admin đặt hàng, backend tải lại Profile API và kiểm tra hạn mức khả dụng trước khi ghi nhận giao dịch. Khi đơn CTV thành công, ví CTV giảm theo giá bán và số dư mẹ giảm theo giá vốn, tạo chênh lệch trong số dư Admin khả dụng.

Ví dụ số dư mẹ là 200.000đ và Admin phân bổ 199.000đ cho CTV, Admin còn 1.000đ khả dụng. Lần tiếp theo gọi Profile API, công thức vẫn sử dụng số dư CTV trong database.

Khi Admin cộng thêm tiền, số dư khả dụng của Admin giảm tương ứng. Khi trừ tiền hoặc xóa CTV, số tiền thu hồi làm tăng phần khả dụng của Admin. Tổng số dư web mẹ được đọc từ Profile API. Cả ba thao tác đều được kiểm tra lại trong backend và ghi sổ cái SQLite.

### 6.3. Quy trình nạp và phân bổ số dư

```mermaid
flowchart TD
    A[CTV chuyển tiền trực tiếp] --> B[Admin xác nhận nhận tiền]
    B --> C[Admin nạp thủ công tại web mẹ]
    C --> D[Web con lấy số dư qua API]
    D --> E[Admin phân bổ số dư nội bộ]
    E --> F[Lưu lịch sử giao dịch]
```

## 7. Luồng đặt hàng

### 7.1. Quy trình mua hàng

```mermaid
flowchart TD
    S[Người dùng chọn server, loại đơn và gói xu] --> Q[Gọi API quote để lấy tổng giá gốc]
    Q --> V[Hiển thị giá bán theo tài khoản]
    V --> A[Người dùng xác nhận mua]
    A --> B[Gọi lại API quote để kiểm tra giá mẹ]
    B --> C{Giá bán thay đổi hoặc thấp hơn giá vốn?}
    C -->|Có| D[Hủy giao dịch]
    C -->|Không| E{Đủ số dư?}
    E -->|Không| F[Từ chối mua]
    E -->|Có| O[Kiểm tra số luồng trống nếu áp dụng]
    O --> G[Tạm giữ giá bán nội bộ]
    G --> H[Gọi API create với giá gốc từ quote]
    H --> I{Kết quả}
    I -->|Tạo đơn và thanh toán thành công| J[Trừ tiền chính thức và lưu đơn]
    I -->|Thất bại xác định| K[Giải phóng tiền giữ hoặc hoàn tiền đã trừ]
    I -->|Không xác định| L[Đề xuất Pending và đối soát]
    J --> M[Ghi nhận chênh lệch và lịch sử]
    K --> N[Lưu lịch sử thất bại]
```

Khi người dùng chọn hoặc thay đổi server, loại đơn hoặc gói xu, website con gọi [Quote API](#103-quote-api) để tự động lấy tổng giá gốc (`quote.total_vnd`) và hiển thị giá bán theo tài khoản. Khi xác nhận mua, backend lấy lại báo giá cho cùng lựa chọn để kiểm tra thay đổi giá.

Website con gọi [Public Capacity API](#102-public-capacity-api) cho máy chủ 1 hoặc 2 trước khi tạm giữ tiền và gửi yêu cầu tạo đơn. Chính sách kiểm tra năng lực của server 3, xử lý khi hết luồng, dữ liệu cũ hoặc API lỗi cần xác nhận theo mục 10.2.

Sau khi người dùng đã chọn loại đơn, gói xu, xác nhận thanh toán và số dư được tạm giữ, backend gọi [Create Order API](#104-create-order-api) với tổng tiền gốc từ báo giá mẹ. Khi API xác nhận đã tạo đơn và thanh toán thành công, backend ghi nhận khoản trừ số dư nội bộ một lần, lưu mã đơn mẹ, trạng thái đơn hàng và trạng thái thanh toán.

### 7.2. Trạng thái nghiệp vụ đề xuất

`PENDING`, `SUCCESS`, `FAILED`, `CANCELLED`.

**TBD** — Ánh xạ trạng thái mẹ.

Response mẫu của API tạo đơn có `order.status=processing` và `order.payment_state=paid`. Đơn hàng đã được thanh toán tại mẹ và đang xử lý. Trạng thái thanh toán và trạng thái thực hiện đơn cần được lưu và theo dõi riêng. Trạng thái `processing` chưa xác nhận việc giao xu đã hoàn tất.

### 7.3. Xử lý tình huống đặc biệt

- **Timeout** — Timeout không chứng minh đơn thất bại. Đề xuất giữ tiền và đối soát trước khi giải phóng hoặc thử lại.
- **Giá thay đổi sau khi gửi đơn** — Nếu mẹ đã tạo đơn thành công dù giá thay đổi trong lúc xử lý, cần đối soát theo API contract. Không giả định có thể hủy đơn mẹ.
- **Kiểm tra giá** — Gọi API `quote` cho cùng server, loại đơn và gói xu trước khi tạo đơn. Nếu tổng tiền gốc thay đổi so với báo giá đã hiển thị, hủy giao dịch theo `BR-005`. API `create` yêu cầu `total_vnd` khớp chính xác `quote.total_vnd`. Cơ chế phản hồi khi giá thay đổi sau lần báo giá cuối cần xác minh với mẹ.

## 8. Lịch sử và dữ liệu nghiệp vụ

### 8.1. Lịch sử giao dịch

Các loại giao dịch đề xuất

`ALLOCATION`, `DEDUCTION` (Admin thu hồi), `HOLD`, `PURCHASE`, `RELEASE`, `REFUND`.

Thông tin của mỗi bản ghi

- ID, tài khoản, người thực hiện.
- Số tiền, số dư trước/sau, khoản giữ trước/sau nếu liên quan.
- Thời điểm, trạng thái, lý do, mã đơn liên quan.

Không sửa/xóa lịch sử tài chính tùy tiện. Điều chỉnh bằng giao dịch mới là đề xuất.

### 8.2. Dữ liệu đơn hàng

Thông tin đề xuất lưu trong đơn hàng

- ID nội bộ, ID mẹ, người mua, vai trò.
- Sản phẩm/số lượng, giá gốc và giá bán tại thời điểm mua, chênh lệch.
- Trạng thái, thời điểm, mã tham chiếu giao dịch.

Không lưu bí mật API hoặc mật khẩu trong log. Chi tiết schema thuộc tài liệu kỹ thuật riêng.

## 9. Dashboard Admin

**Yêu cầu xác nhận** — thống kê và biểu đồ, hiển thị chênh lệch lợi nhuận.

### 9.1. KPI đề xuất

- Số dư mẹ.
- Tổng số dư đã phân bổ.
- Số dư khả dụng (khi công thức được chốt).
- Tổng giá trị đơn thành công.
- Giá vốn.
- Chênh lệch gộp.
- Số đơn theo trạng thái.
- Số tài khoản CTV.

### 9.2. Biểu đồ đề xuất

- Doanh thu/giá vốn theo thời gian.
- Chênh lệch theo thời gian.
- Phân bố trạng thái đơn.

### 9.3. Quy tắc báo cáo

- **TBD** — Bộ lọc thời gian, múi giờ và định nghĩa kỳ báo cáo.
- Không tính đơn thất bại hoặc chưa xác định vào doanh thu đã thực hiện.

## 10. Tích hợp API mẹ

| Nhóm | Mục đích | Điều kiện |
| --- | --- | --- |
| Danh mục/giá | Lấy máy chủ, gói xu, giá hiện hành và trạng thái đặt hàng | [Catalog API](#101-catalog-api) đã có endpoint, xác thực Bearer và response mẫu. Giới hạn tần suất và mã lỗi TBD |
| Năng lực máy chủ | Kiểm tra số luồng Auto-Radar còn trống trước khi tạo đơn | [Public Capacity API](#102-public-capacity-api) công khai, giới hạn 120 request/phút/IP |
| Số dư | Hiển thị số dư tài khoản mẹ và kiểm tra khả năng chi trả | [Profile API](#105-profile-api) đã xác nhận endpoint và trường `data[0].money` |
| Báo giá | Tự động tính tổng tiền gốc (`quote.total_vnd`) theo server, loại đơn và gói xu đã chọn | [Quote API](#103-quote-api) đã có endpoint, xác thực Bearer, query và response mẫu. Mã lỗi và thời hạn báo giá TBD |
| Tạo đơn | Tạo đơn và thanh toán tại mẹ theo giá gốc sau khi người dùng xác nhận mua | [Create Order API](#104-create-order-api) đã có endpoint, xác thực Bearer, payload và response mẫu. Mã lỗi TBD |
| Lịch sử/đối soát đơn | Tra cứu trạng thái, tiến độ giao Xu, mã phòng và số dư ví tại mẹ | [History API](#106-history-api) đã có endpoint, tham số lọc, phân trang và response mẫu. Đồng bộ tự động đang chờ triển khai |

### 10.1. Catalog API

API lấy danh sách tùy chọn để hiển thị trên màn hình tạo đơn hàng, phục vụ yêu cầu `FR-010`.

#### Request

| Thuộc tính | Giá trị |
| --- | --- |
| Method | `GET` |
| Endpoint | `https://shipxu.com/api/ship-xu.php` |
| Query | `action=catalog` |
| Xác thực | `Authorization: Bearer YOUR_API_KEY` |
| Header | `Accept: application/json` |

Ví dụ request cho backend website con.

```bash
curl -s "https://shipxu.com/api/ship-xu.php?action=catalog" \
  -H "Accept: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

#### Response mẫu

```json
{
  "servers": [
    {
      "id": 1,
      "name": "Tiêu chuẩn",
      "mode": "standard",
      "enabled": true,
      "price_per_million": 4000,
      "ordering_available": true
    }
  ],
  "packages": [4, 8, 12, 16, 20],
  "large_packages": {
    "minimum": 10,
    "maximum": 1000,
    "presets": [10, 20, 50, 100, 500, 1000],
    "ordering_available": true
  },
  "ordering_available": true
}
```

#### Dữ liệu response

| Field | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- |
| `servers` | Array | Danh sách máy chủ |
| `servers[].id` | Integer | ID máy chủ |
| `servers[].name` | String | Tên hiển thị của máy chủ |
| `servers[].mode` | String | Chế độ máy chủ |
| `servers[].enabled` | Boolean | Trạng thái kích hoạt máy chủ |
| `servers[].price_per_million` | Number | Đơn giá gốc cho mỗi triệu xu |
| `servers[].ordering_available` | Boolean | Máy chủ hiện có thể nhận đơn |
| `packages` | Array of numbers | Danh sách gói tiêu chuẩn |
| `large_packages.minimum` | Number | Giá trị nhỏ nhất của gói lớn |
| `large_packages.maximum` | Number | Giá trị lớn nhất của gói lớn |
| `large_packages.presets` | Array of numbers | Các gói lớn được gợi ý |
| `large_packages.ordering_available` | Boolean | Trạng thái đặt hàng gói lớn |
| `ordering_available` | Boolean | Trạng thái đặt hàng toàn hệ thống |

#### Sử dụng trên màn hình tạo đơn hàng

- Hiển thị danh sách máy chủ, gói tiêu chuẩn và tùy chọn gói lớn theo response thực tế.
- Sử dụng `price_per_million` để hiển thị đơn giá của máy chủ. Khi người dùng chọn gói, gọi API `quote` để lấy tổng giá gốc và áp dụng quy tắc giá theo tài khoản tại mục 5.
- Đề xuất kiểm tra `ordering_available` toàn hệ thống, `enabled` và `ordering_available` của máy chủ đã chọn trước khi cho phép đặt hàng. Với gói lớn, kiểm tra thêm `large_packages.ordering_available`.
- Kiểm tra lại giá hiện hành trước khi gửi đơn theo `FR-011` và `FR-016`.

Các lựa chọn gói tương ứng với số triệu xu (`amount_millions`) trong API báo giá tại mục 10.3 và API tạo đơn tại mục 10.4. Tổng giá gốc gửi khi tạo đơn phải khớp với `quote.total_vnd`.

**Kết quả kiểm tra tích hợp** — Request `action=catalog` với Bearer API Key trả về HTTP 200. Khi bổ sung `for_child=1`, cùng API Key nhận HTTP 401 (`login_required`). Backend sử dụng `action=catalog`. Cần xác nhận cơ chế dành riêng cho website con nếu yêu cầu `for_child=1`.

Response thực tế có thể cung cấp thêm `servers[].service_type`, `servers[].packages`, `servers[].unit_short`, `servers[].unit_label`, `servers[].rate_unit`, `servers[].large_price_per_million` và `servers[].large_enabled`. Website con ưu tiên danh sách gói và đơn vị của server đã chọn. Server bị tắt (`enabled=false`) có thể thiếu `ordering_available`.

**TBD** — Giới hạn tần suất và các response lỗi khác của Catalog API.

### 10.2. Public Capacity API

#### Mục đích sử dụng

API kiểm tra số luồng Auto-Radar còn trống của máy chủ tại website mẹ. Website con sử dụng thông tin này để đánh giá khả năng tiếp nhận và xử lý đơn hàng của server được người dùng chọn trước khi gọi API tạo đơn.

API `catalog` cung cấp danh sách server, gói xu và giá. API `public_capacity` cung cấp thông tin về năng lực xử lý của từng server tại thời điểm truy vấn.

#### Request

| Thuộc tính | Giá trị |
| --- | --- |
| Method | `GET` |
| Endpoint | `https://shipxu.com/api/ship-xu.php` |
| Query | `action=public_capacity` |
| Xác thực | Public, không cần API Key |
| Giới hạn tần suất | 120 request/phút/IP |

| Tham số | Vị trí | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- | --- |
| `server_id` | Query | Integer | ID máy chủ cần kiểm tra (`1` hoặc `2`, mặc định `1`) |

```bash
curl -s "https://shipxu.com/api/ship-xu.php?action=public_capacity&server_id=1"
```

#### Response mẫu (HTTP 200)

```json
{
  "remaining_threads": 12,
  "stale": false
}
```

| Field | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- |
| `remaining_threads` | Integer | Số luồng Auto-Radar còn trống của máy chủ được chọn. Ví dụ trên có 12 luồng trống. |
| `stale` | Boolean | `false` nếu dữ liệu còn mới, `true` nếu dữ liệu đã cũ và có thể chưa phản ánh trạng thái hiện tại. |

Trong kết quả gọi thử trước đó, API còn trả về `queue_count` (số đơn đang chờ) và `queue_max` (sức chứa tối đa của hàng chờ). Cần xác nhận khi nào hai trường này xuất hiện và quy tắc tiếp nhận đơn vào hàng chờ.

#### Sử dụng trong luồng tạo đơn

1. Lấy danh sách server từ API `catalog` và cho người dùng chọn server.
2. Gọi `public_capacity` với `server_id` của server đã chọn trước khi gửi yêu cầu tạo đơn theo mục 7.
3. Sử dụng `remaining_threads` và `stale` để đánh giá tình trạng xử lý của server.

| Tình huống | Cách xử lý đề xuất |
| --- | --- |
| Còn luồng trống, `stale=false` | Tiếp tục các bước kiểm tra và tạo đơn. |
| `remaining_threads=0` | Hiển thị server đang hết luồng trống. Xác nhận khả năng nhận đơn vào hàng chờ trước khi quyết định tạo đơn. |
| `stale=true` | Hiển thị trạng thái dữ liệu chưa cập nhật và kiểm tra lại khi phù hợp. |
| HTTP 429 | Đã vượt giới hạn tần suất. Giảm tần suất gọi API và thử lại sau. |

Số luồng trống có thể thay đổi giữa thời điểm kiểm tra và thời điểm gửi đơn. Kết quả của API tạo đơn quyết định giao dịch có thành công hay không.

**TBD** — Số luồng cần thiết cho mỗi đơn, chính sách hàng chờ, xử lý khi hết luồng hoặc dữ liệu cũ, response lỗi ngoài HTTP 429 và tần suất làm mới dữ liệu.

### 10.3. Quote API

#### Mục đích sử dụng

API báo giá tự động tính tổng tiền gốc tại website mẹ dựa trên server, loại đơn và số triệu xu đã chọn. Website con gọi API này khi người dùng hoàn tất hoặc thay đổi các lựa chọn, hiển thị giá bán theo tài khoản, sau đó truyền trực tiếp `quote.total_vnd` vào trường `total_vnd` của API `create` khi người dùng xác nhận mua.

#### Request

| Thuộc tính | Giá trị |
| --- | --- |
| Method | `GET` |
| Endpoint | `https://shipxu.com/api/ship-xu.php` |
| Query | `action=quote` |
| Xác thực | `Authorization: Bearer YOUR_API_KEY` |

| Tham số | Vị trí | Kiểu dữ liệu | Bắt buộc | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `server_id` | Query | Integer | Không đánh dấu bắt buộc | `1` hoặc `2` cho đơn thường, `3` cho Ship Hộ / Login. Website con truyền ID server đang được chọn. |
| `amount_millions` | Query | Integer | Có | Số triệu xu (`4`, `8`, `12`, `16`, `20` cho `standard`, từ `10` đến `1000` cho `login_run`). |
| `mode` | Query | String | Không | `standard` (mặc định) hoặc `login_run`. |

```bash
curl -s "https://shipxu.com/api/ship-xu.php?action=quote&server_id=1&amount_millions=4&mode=standard" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

#### Response mẫu

```json
{
  "quote": {
    "server_id": 1,
    "server_name": "Tiêu chuẩn",
    "mode": "standard",
    "amount_millions": 4,
    "price_per_million": 4000,
    "total_vnd": 16000,
    "server_accepts_orders": true
  },
  "ordering_available": true
}
```

| Field | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- |
| `quote.server_id` | Integer | ID server được báo giá. |
| `quote.server_name` | String | Tên server (có trong response mẫu, không có trong lần kiểm tra thực tế). |
| `quote.mode` | String | Loại đơn được báo giá. |
| `quote.amount_millions` | Integer | Số triệu xu được chọn. |
| `quote.price_per_million` | Integer | Đơn giá gốc tại mẹ cho mỗi triệu xu. |
| `quote.total_vnd` | Integer | Tổng tiền gốc tại mẹ (VNĐ), dùng để truyền vào API `create`. |
| `quote.server_accepts_orders` | Boolean | Server được chọn có đang nhận đơn hay không. |
| `ordering_available` | Boolean | Toàn hệ thống có đang nhận đơn hay không. |

#### Kết nối báo giá với API tạo đơn

1. Khi người dùng chọn hoặc thay đổi server, loại đơn hoặc gói xu, backend gọi `quote` với các giá trị hiện tại.
2. Hiển thị tổng tiền bán cho CTV dựa trên `quote.total_vnd` và quy tắc giá tại mục 5. Đề xuất chỉ cho xác nhận mua khi báo giá hợp lệ, khớp với lựa chọn hiện tại và cả `server_accepts_orders` lẫn `ordering_available` đều là `true`.
3. Khi người dùng xác nhận mua, gọi lại `quote` để kiểm tra giá và trạng thái nhận đơn. Nếu giá thay đổi, hủy giao dịch theo `BR-005`.
4. Sau các bước kiểm tra và tạm giữ số dư nội bộ, backend tự động chuyển tổng giá gốc và thông tin gói đã chọn vào API `create`. Người dùng không cần nhập lại tổng tiền.

Ví dụ với response mẫu trên.

| Dữ liệu từ Quote API | Tham số trong Create Order API | Giá trị |
| --- | --- | --- |
| `quote.server_id` | `server_id` | `1` |
| `quote.mode` | `mode` | `standard` |
| `quote.amount_millions` | `amount_millions` | `4` |
| `quote.total_vnd` | `total_vnd` | `16000` |

Giá gốc cho gói 4 triệu xu trong response là 16.000 VNĐ (đơn giá 4.000 VNĐ/triệu xu). Backend lấy trực tiếp con số `16000` để gửi `total_vnd` tới website mẹ. Số tiền trừ tài khoản con được xác định theo giá bán của vai trò tương ứng.

**Kết quả kiểm tra thực tế** — Đơn giá trả về từ `quote` có thể khác đơn giá trong `catalog` đối với cùng server. Vì vậy tổng tiền và đơn giá của lựa chọn hiện tại được lấy trực tiếp từ báo giá. API `quote` còn trả về các trường `service_type` và `currency`. Đã xác nhận báo giá HTTP 200 cho server 1, server 2 và server 5 (Ship Đạn AWM) với các gói tương ứng từ catalog.

**TBD** — Thời hạn báo giá, mặc định `server_id` khi không truyền, giới hạn tần suất và response lỗi, hành vi khi giá thay đổi giữa lần gọi `quote` cuối và `create`.

### 10.4. Create Order API

#### Mục đích sử dụng

API tạo đơn hàng trên website mẹ và thực hiện thanh toán từ số dư tài khoản mẹ sau khi CTV đã chọn xong loại đơn, máy chủ, gói xu, nhập thông tin cần thiết và xác nhận mua trên website con. Backend kiểm tra giá, năng lực máy chủ nếu áp dụng và tạm giữ số dư nội bộ trước khi gửi yêu cầu.

API hỗ trợ hai loại đơn hàng.

| Loại đơn | `mode` | `server_id` | Gói xu (triệu xu) |
| --- | --- | --- | --- |
| Đơn thường | `standard` (mặc định) | `1`, `2` | `4`, `8`, `12`, `16`, `20` |
| Đơn lớn / Ship Hộ / Login | `login_run` | `3` | Từ `10` đến `1000` |

#### Request

| Thuộc tính | Giá trị |
| --- | --- |
| Method | `POST` |
| Endpoint | `https://shipxu.com/api/ship-xu.php` |
| Query | `action=create` |
| Xác thực | `Authorization: Bearer YOUR_API_KEY` |
| Content-Type | `application/x-www-form-urlencoded` |

| Tham số | Vị trí | Kiểu dữ liệu | Bắt buộc | Ý nghĩa |
| --- | --- | --- | --- | --- |
| `server_id` | Form | Integer | Có | `1` hoặc `2` cho đơn thường, `3` cho Ship Hộ / Login. |
| `amount_millions` | Form | Integer | Có | Gói xu `4, 8, 12, 16, 20` (`standard`) hoặc `10–1000` (`login_run`). |
| `total_vnd` | Form | Integer | Có | Tổng tiền VNĐ khớp chính xác `quote.total_vnd`. |
| `request_key` | Form | String | Có | Khóa chống trùng gồm 32 ký tự hex (`[0-9a-f]{32}`), tự sinh bằng CSPRNG trước khi gửi. |
| `guide_acknowledged` | Form | String | Có | Luôn truyền `1` để xác nhận đã đọc hướng dẫn. |
| `mode` | Form | String | Không | `standard` (mặc định) hoặc `login_run` (đơn lớn 10M–1B). |
| `player_id` | Form | String | Khi `mode=login_run` | UID người chơi gồm 4–32 chữ số. |
| `login_provider` | Form | String | Khi `mode=login_run` | Nhà cung cấp đăng nhập, `garena` hoặc `google`. |
| `character_name` | Form | String | Khi `mode=login_run` | Tên nhân vật, 1–32 ký tự. |

Ví dụ tạo đơn thường 4 triệu xu, giá gốc 16.000 VNĐ.

```bash
curl -s -X POST "https://shipxu.com/api/ship-xu.php?action=create" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d "server_id=1&amount_millions=4&total_vnd=16000" \
  -d "request_key=0123456789abcdef0123456789abcdef&guide_acknowledged=1"
```

`request_key` trong ví dụ là giá trị minh họa. Backend phải tự sinh khóa cho giao dịch thực tế. API Key được cấu hình tại backend và giữ bí mật.

#### Response mẫu

```json
{
  "order": {
    "order_code": "DH_A1B2C3D4",
    "status": "processing",
    "payment_state": "paid",
    "room_id": "987654"
  },
  "replayed": false,
  "radar_dispatch": "confirmed",
  "balance": 247436,
  "held_balance": 0,
  "available_balance": 247436,
  "next_request_key": "fedcba9876543210fedcba9876543210"
}
```

| Field | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- |
| `order.order_code` | String | Mã đơn hàng tại website mẹ, dùng để lưu và đối soát đơn. |
| `order.status` | String | Trạng thái xử lý đơn hàng. `processing` nghĩa là đang xử lý. |
| `order.payment_state` | String | Trạng thái thanh toán. `paid` nghĩa là đã thanh toán. |
| `order.room_id` | String | ID phòng của đơn hàng theo response mẫu. |
| `replayed` | Boolean | Cho biết response là kết quả trả lại từ yêu cầu đã xử lý trước đó. |
| `radar_dispatch` | String | Trạng thái điều phối Radar. Giá trị mẫu `confirmed` thể hiện điều phối đã được xác nhận. |
| `balance` | Integer | Số dư tài khoản mẹ trả về sau giao dịch. |
| `held_balance` | Integer | Số dư đang được tạm giữ tại mẹ. |
| `available_balance` | Integer | Số dư khả dụng tại mẹ. |
| `next_request_key` | String | Khóa request tiếp theo do API trả về. Quy tắc sử dụng cần xác nhận. |

#### Xử lý thanh toán tại website con

1. Lấy báo giá mẹ qua [Quote API](#103-quote-api) cho server, loại đơn và gói xu được chọn. Khi người dùng xác nhận, gọi lại `quote` để kiểm tra giá và hủy giao dịch nếu giá đã thay đổi theo `BR-005`.
2. Tính giá bán nội bộ theo tài khoản. Kiểm tra số dư CTV và tạm giữ đúng giá bán nội bộ.
3. Sinh UUID v4 một lần khi người dùng xác nhận thanh toán, lưu cùng dữ liệu giao dịch và gửi qua header `Idempotency-Key`. Backend bỏ dấu gạch ngang của UUID để tạo `request_key` hợp lệ gồm 32 ký tự hex, lưu khoản giữ và khóa trước khi gọi API `create` với `total_vnd=quote.total_vnd`.
4. Khi response xác nhận tạo đơn và thanh toán thành công, trừ khoản đã giữ đúng một lần, lưu `order_code`, `status`, `payment_state`, `room_id`, kết quả điều phối Radar và ghi nhận chênh lệch giá theo mục 5.
5. Sử dụng các trường `balance`, `held_balance`, `available_balance` để cập nhật thông tin số dư mẹ phục vụ Admin và đối soát. Số dư nội bộ của CTV được cập nhật qua giao dịch sổ cái tương ứng.

#### Chống trùng và xử lý lỗi

- Mỗi giao dịch thanh toán sử dụng một UUID v4 trong header `Idempotency-Key`. Mọi lần thử lại đều dùng cùng UUID, cùng `request_key` dạng hex và cùng nội dung thanh toán. Backend trả lại kết quả đã lưu nếu giao dịch hoàn tất, đồng thời từ chối dùng cùng UUID cho dữ liệu khác.
- Khi `replayed=true`, đối chiếu kết quả với giao dịch nội bộ và chỉ ghi nhận khoản trừ, đơn hàng và chênh lệch một lần. Backend lưu giao dịch trước khi gửi yêu cầu tạo đơn để khôi phục sau khi khởi động lại.
- Với lỗi xác định chưa tạo đơn và chưa thanh toán tại mẹ, giải phóng khoản giữ hoặc hoàn khoản đã trừ theo `FR-012` và `BR-007`.
- Khi timeout hoặc kết quả chưa rõ, giữ trạng thái giao dịch đang đối soát theo mục 7.3. Trong luồng hiện tại, người dùng có thể yêu cầu thử lại bằng cùng khóa đã lưu để nhận kết quả replay của mẹ. Khi đã có mã đơn mẹ, có thể sử dụng [History API](#106-history-api) để kiểm tra trạng thái. Giải phóng tiền khi xác nhận thất bại. Thời hạn lưu khóa và cách tra cứu giao dịch chưa có mã đơn cần xác nhận.

Admin tạo tài khoản CTV trên trang Cộng tác viên, có thể cấp số dư ban đầu. CTV sử dụng ví SQLite riêng và chênh lệch giá theo từng máy chủ đã lưu. Backend kiểm tra giá bán từ database, báo giá gốc và số dư mẹ; tạm giữ giá bán rồi ghi nhận trừ tiền trong ví CTV khi mẹ xác nhận thanh toán. Giá vốn, giá bán, khóa chống trùng và lịch sử đơn được lưu trong SQLite.

Admin mở chi tiết CTV để xem lịch sử mua (`GET /api/users/:id/orders`), cộng/trừ tiền (`POST /api/users/:id/balance`) và xóa tài khoản (`DELETE /api/users/:id`). Cộng/trừ tiền sử dụng UUID chống trùng. Bảng `payment_sessions` đánh dấu phiên ngay khi nhận yêu cầu thanh toán; các đơn `held` hoặc `uncertain` trong `orders` tiếp tục khóa thao tác quản lý đến khi có kết quả. Backend trả HTTP 409 cùng thông báo nếu tài khoản đang giao dịch hoặc chờ đối soát. Tài khoản xóa được lưu với `deleted_at`, khóa truy cập và thu hồi phiên đăng nhập; số dư được thu hồi về Admin, lịch sử mua vẫn tra cứu được. Admin cập nhật giá qua `PUT /api/users/:id/prices` trong chi tiết CTV. Backend kiểm tra báo giá gốc, danh sách gói đã xác nhận và phiên giao dịch trước khi ghi chênh lệch mới; CTV tải lại danh mục khi phát hiện cấu hình thay đổi trong lần đồng bộ ví tiếp theo, đồng thời tự cập nhật danh mục và báo giá mỗi 30 giây khi mở trang tạo đơn. Dashboard đang chờ triển khai.

**TBD** — Mã lỗi và trạng thái đầy đủ của đơn hàng/thanh toán/Radar, cách xử lý `total_vnd` không khớp báo giá, thời hạn của `request_key`, hành vi khi gửi lại cùng khóa, cách sử dụng `next_request_key`, tra cứu bằng khóa request khi chưa có mã đơn và khả năng kiểm tra năng lực server 3.

### 10.5. Profile API

API lấy thông tin tài khoản và số dư thực tế của tài khoản ShipXu sở hữu API Key.

| Thuộc tính | Giá trị |
| --- | --- |
| Method | `GET` |
| Endpoint | `https://shipxu.com/api/profile.php` |
| Xác thực | `Authorization: Bearer YOUR_API_KEY` |
| Tham số | Không yêu cầu |

```bash
curl -s "https://shipxu.com/api/profile.php" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

Response minh họa theo cấu trúc đã xác minh.

```json
{
  "status": "success",
  "data": [
    {
      "username": "tai_khoan_mau",
      "money": "263436.00"
    }
  ]
}
```

| Field | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- |
| `status` | String | Trạng thái của yêu cầu đọc dữ liệu. |
| `data[0].username` | String | Tên tài khoản sở hữu API Key. |
| `data[0].money` | String | Số dư thực tế VNĐ. Backend chuẩn hóa chuỗi số như `263436.00` thành số nguyên `263436`. |

Backend gọi Profile API khi Admin tải ví, trước khi tạo đơn và sau khi có kết quả thanh toán. Số dư web mẹ lấy từ `money`; số dư Admin khả dụng tính theo mục 6.2 sau khi đọc lại số dư CTV và các khoản giữ. CTV xem số dư và khoản giữ của ví nội bộ của mình. Khi mẹ xác nhận thanh toán, giải phóng khoản giữ và đọc lại số dư từ Profile API.

Admin có thể làm mới hai số dư trên thanh đầu trang; ứng dụng cũng tải lại khi mở trang, quay lại cửa sổ và cấp số dư ban đầu thành công. Tần suất đồng bộ định kỳ còn TBD.

### 10.6. History API

#### Mục đích sử dụng

API lấy danh sách đơn thuộc tài khoản ShipXu sở hữu API Key, kèm tiến độ giao Xu, trạng thái đơn và thanh toán, mã phòng còn hiệu lực, Match ID, con trỏ phân trang và số dư ví. Website con có thể sử dụng API để theo dõi đơn sau khi gọi `create`, cập nhật lịch sử mua hàng và đối soát giao dịch thất bại hoặc được hoàn tiền.

#### Request

| Thuộc tính | Giá trị |
| --- | --- |
| Method | `GET` |
| Endpoint | `https://shipxu.com/api/ship-xu.php` |
| Query | `action=history` |
| Xác thực | `Authorization: Bearer YOUR_API_KEY` |

| Tham số | Vị trí | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- | --- |
| `limit` | Query | Integer | Số đơn mỗi trang: `5`, `10` (mặc định), `50` hoặc `100`. |
| `status` | Query | String | Lọc trạng thái: `pending`, `processing`, `completed`, `failed`, `refunded`. |
| `code` | Query | String | Lọc theo tiền tố mã đơn (`order_code`). |
| `before` | Query | Integer | Truyền `next_cursor` từ phản hồi trước để tải trang tiếp theo. |

```bash
curl -s "https://shipxu.com/api/ship-xu.php?action=history&limit=10" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

Ví dụ tra cứu theo mã đơn.

```bash
curl -s "https://shipxu.com/api/ship-xu.php?action=history&code=DH_A1B2C3D4&limit=10" \
  -H "Authorization: Bearer YOUR_API_KEY"
```

#### Response mẫu

```json
{
  "orders": [
    {
      "id": 1024,
      "order_code": "DH_A1B2C3D4",
      "server_name": "Tiêu chuẩn",
      "amount_millions": 4,
      "delivered_millions": 4,
      "total_vnd": 16000,
      "status": "completed",
      "payment_state": "paid",
      "room_id": null,
      "created_at": "2026-12-01 14:30:00"
    }
  ],
  "next_cursor": null,
  "wallet": {
    "balance": 247436,
    "held_balance": 0,
    "available_balance": 247436
  }
}
```

| Field | Kiểu dữ liệu | Ý nghĩa |
| --- | --- | --- |
| `orders` | Array | Danh sách đơn ở trang hiện tại. |
| `orders[].id` | Integer | ID đơn tại website mẹ. |
| `orders[].order_code` | String | Mã đơn tại website mẹ, dùng để đối chiếu với `orders.external_order_code` trong SQLite. |
| `orders[].server_name` | String | Tên máy chủ xử lý đơn. |
| `orders[].amount_millions` | Integer | Số triệu Xu đã đặt. |
| `orders[].delivered_millions` | Number | Số triệu Xu đã giao. |
| `orders[].total_vnd` | Integer | Tổng tiền của đơn tại website mẹ (VNĐ). |
| `orders[].status` | String | Trạng thái xử lý đơn. |
| `orders[].payment_state` | String | Trạng thái thanh toán của đơn. |
| `orders[].room_id` | String hoặc null | Mã phòng còn hiệu lực, có thể là `null`. |
| `orders[].created_at` | String | Thời điểm tạo đơn. |
| `next_cursor` | Integer hoặc null | Con trỏ trang tiếp theo. `null` nghĩa là hết kết quả. |
| `wallet.balance` | Integer | Số dư tài khoản mẹ (VNĐ). |
| `wallet.held_balance` | Integer | Số tiền đang được giữ tại mẹ (VNĐ). |
| `wallet.available_balance` | Integer | Số dư khả dụng tại mẹ (VNĐ). |

API cũng cung cấp Match ID theo mô tả. Tên trường, kiểu dữ liệu và điều kiện xuất hiện cần xác nhận từ response thực tế.

#### Trạng thái đơn hàng

| `status` | Hiển thị trên website con | Xử lý đề xuất |
| --- | --- | --- |
| `pending` | Đang chờ | Theo dõi trạng thái và khoản giữ hiện tại. |
| `processing` | Đang xử lý | Cập nhật tiến độ giao Xu và mã phòng. |
| `completed` | Hoàn tất | Cập nhật kết quả giao Xu và xác nhận trạng thái thanh toán. |
| `failed` | Thất bại | Đối soát thanh toán trước khi giải phóng hoặc hoàn tiền. |
| `refunded` | Đã hoàn tiền | Đối soát khoản hoàn tại mẹ và ghi nhận khoản hoàn tương ứng trong ví CTV. |

#### Đồng bộ và đối soát tại website con (đề xuất)

1. Backend gọi API bằng Bearer token từ ENV. Khi đồng bộ nhiều trang, truyền `next_cursor` vào `before` và giữ nguyên các bộ lọc cho đến khi `next_cursor=null`.
2. Ghép đơn với bản ghi nội bộ bằng mã `order_code` chính xác vì bộ lọc `code` tìm theo tiền tố. Dùng `user_id` đã lưu trong SQLite để xác định chủ đơn. Admin xem toàn bộ đơn nội bộ, CTV chỉ xem đơn của mình.
3. Cập nhật trạng thái, số Xu đã giao, mã phòng và Match ID khi có dữ liệu. Giữ nguyên giá vốn, giá bán và khóa chống trùng đã lưu lúc đặt hàng.
4. Đối chiếu đồng thời `status` và `payment_state`. Một đơn có thể mang `status=refunded` trong khi `payment_state=paid`. Khi xác minh hoàn tiền toàn phần, giải phóng khoản giữ nếu chưa trừ tiền, hoặc hoàn đúng giá bán nội bộ đã trừ của CTV nếu đã thanh toán. Ghi sổ cái nguyên tử với khóa hoàn tiền duy nhất theo đơn để tránh hoàn trùng. Nếu giao Xu một phần hoặc hoàn tiền một phần, cần xác nhận giá trị hoàn trước khi cập nhật ví.
5. Dùng thông tin ví mẹ để đối soát số dư Admin. Số dư CTV tiếp tục được tính từ ví SQLite. Khi API lỗi hoặc chưa tìm thấy đơn, giữ trạng thái đối soát và thử lại khi phù hợp.

`history` cung cấp lịch sử theo tài khoản mẹ. Đơn chưa có mã đối chiếu trong SQLite (ví dụ đơn tạo trực tiếp tại mẹ) cần xác định chủ sở hữu trước khi ghi nhận vào ví CTV. Giao dịch timeout chưa nhận được `order_code` vẫn cần cơ chế replay với cùng `request_key` để tìm đúng đơn.

**Trạng thái tích hợp** — Đã nhận thông tin API và response mẫu. Backend hiện lưu lịch sử từ kết quả `create` trong SQLite. Đồng bộ trạng thái và hoàn tiền tự động qua `history` đang chờ triển khai.

**TBD** — Giới hạn tần suất, mã lỗi, múi giờ của `created_at`, tên trường Match ID, trạng thái thanh toán đầy đủ, quy tắc hoàn tiền toàn phần/một phần và tần suất đồng bộ.

### 10.7. Nguyên tắc tích hợp

- Không tự phát minh endpoint, response hoặc webhook.
- Đề xuất gọi API mẹ từ backend để bảo vệ credentials. Không để khóa API ở frontend.
- Khi API giá lỗi, đề xuất không cho đặt theo giá cũ chưa xác minh.
- Hiển thị lỗi đồng bộ số dư thay vì coi dữ liệu cũ là số dư mới.

## 11. Yêu cầu phi chức năng (đề xuất cần xác nhận)

| ID | Yêu cầu |
| --- | --- |
| NFR-001 | Kiểm tra phân quyền và quyền sở hữu dữ liệu ở backend, không chỉ ẩn UI |
| NFR-002 | Mật khẩu được băm an toàn; API credentials bảo mật; truyền tải HTTPS |
| NFR-003 | Thao tác số dư nguyên tử, chống mua đồng thời vượt số dư |
| NFR-004 | Chống tạo đơn/trừ tiền/hoàn tiền trùng bằng khóa định danh giao dịch và khả năng idempotency của mẹ nếu có |
| NFR-005 | Lưu audit log, có khả năng đối soát; không ghi thông tin nhạy cảm |
| NFR-006 | UI responsive, thông báo trạng thái rõ ràng; mục tiêu hiệu năng và SLA TBD |
| NFR-007 | Số tiền VNĐ dùng biểu diễn chính xác, không dùng số thực gây sai số; chính sách sao lưu và lưu trữ TBD |

## 12. Acceptance Criteria

| ID | Given | When | Then |
| --- | --- | --- | --- |
| AC-01 | Admin đăng nhập | Tạo tài khoản CTV | Tài khoản có đúng vai trò và có thể đăng nhập khi hoạt động |
| AC-02 | Tài khoản con hoạt động | Admin khóa rồi mở khóa | Không mua được khi khóa; khôi phục quyền khi mở khóa |
| AC-03 | CTV đăng nhập | Truy cập dữ liệu người khác hoặc chức năng Admin | Bị từ chối |
| AC-04 | Admin hoặc tài khoản con đăng nhập | Đổi mật khẩu | Admin được đổi của mình; tài khoản con không được tự đổi |
| AC-05 | Admin có tài khoản con | Reset mật khẩu | Mật khẩu mới có hiệu lực theo chính sách xác thực |
| AC-06 | Admin đã nạp tiền ở mẹ | Lấy số dư qua API | UI hiển thị số dư trả về từ mẹ |
| AC-07 | Admin thực hiện cộng/trừ hợp lệ | Giao dịch hoàn tất | Số dư nội bộ cập nhật và lịch sử được lưu |
| AC-08 | Giá mẹ hiện hành đã biết | Admin mở form tạo CTV | Hiển thị danh mục và giá gốc thực tế theo báo giá |
| AC-09 | CTV có đơn giá được Admin thiết lập | CTV chọn máy chủ và gói | Giá hiển thị và số tiền trừ bằng tổng Quote gốc cộng chênh lệch đã lưu nhân số lượng |
| AC-10 | Người dùng xác nhận mua | Giá bán đã xác nhận thay đổi hoặc thấp hơn giá vốn mới | Hủy giao dịch, không trừ tiền chính thức |
| AC-11 | Giá không đổi, đủ số dư | Đặt hàng | Tạm giữ giá bán và gửi API `create` với `total_vnd` khớp báo giá gốc (`quote.total_vnd`), kèm `request_key` hợp lệ |
| AC-12 | Đơn đang giữ tiền | Mẹ xác nhận tạo đơn và thanh toán thành công | Trừ đúng giá bán một lần, lưu đơn, trạng thái thanh toán và chênh lệch |
| AC-13 | Đơn đang giữ tiền | Mẹ xác nhận thất bại | Giải phóng tiền giữ; nếu đã trừ thì hoàn đúng khoản đã trừ; lưu lịch sử |
| AC-14 | Có đơn hàng của nhiều người | Xem lịch sử | Admin thấy toàn bộ; tài khoản con chỉ thấy đơn của mình |
| AC-15 | Có giao dịch thành công | Admin xem thống kê | Hiển thị chênh lệch và biểu đồ; không có chức năng rút lợi nhuận |
| AC-16 | Người dùng đang chọn gói xu | Chọn hoặc thay đổi server, loại đơn, gói xu | Gọi `quote`, tự động cập nhật giá bán theo tài khoản và chuyển đúng `quote.total_vnd` vào `create` khi giao dịch được xác nhận hợp lệ |
| AC-17 | Giao dịch đã có UUID thanh toán | Gửi lại cùng UUID và dữ liệu, kể cả sau khi timeout hoặc khởi động lại | Dùng lại đúng `request_key`; ghi nhận đơn và khoản trừ tiền đúng một lần khi xác nhận thanh toán thành công |

### 12.1. Kiểm thử bổ sung đề xuất

- Timeout và phản hồi trùng.
- Mua đồng thời.
- Thu hồi khi có khoản giữ.
- API lỗi.
- Khóa tài khoản khi đơn đang xử lý.

## 13. Câu hỏi mở và điều kiện triển khai

| ID | Câu hỏi | Mức độ |
| --- | --- | --- |
| TBD-02 | Catalog API, Public Capacity API, Quote API, Create Order API, Profile API và History API đã có endpoint và response mẫu. Cần xác nhận các chi tiết còn TBD tại mục 10.1–10.6, quy tắc idempotency, tra cứu khi chưa có mã đơn, hoàn tiền và webhook. | **Blocker tích hợp** |
| TBD-03 | Quy trình thu hồi, cấp thêm số dư sau khi tạo tài khoản và đối soát lợi nhuận? | Cần xác nhận |
| TBD-04 | Xử lý timeout, trạng thái chưa rõ, thay đổi giá sau khi gửi và thời hạn giữ tiền? | **Blocker giao dịch** |
| TBD-05 | CTV có xem lịch sử biến động ví cá nhân không? | Cần xác nhận |
| TBD-06 | KPI, kỳ báo cáo, phí và quy tắc tính chênh lệch thực tế? | Cần xác nhận |
| TBD-07 | Chính sách reset mật khẩu, thu hồi phiên khi khóa/reset, xử lý đơn đang chạy khi khóa? | Cần xác nhận |
| TBD-08 | Độ trễ đồng bộ chấp nhận được, SLA, lưu trữ và sao lưu? | Cần xác nhận |

## 14. Tiêu chí hoàn thành và quản trị thay đổi

- Các yêu cầu đã xác nhận phải có kiểm thử tương ứng.
- Các blocker phải được Product Owner xác nhận trước khi triển khai phần phụ thuộc.
- Đối soát số dư và đơn hàng trên môi trường test trước khi vận hành thật.
- Mọi thay đổi nghiệp vụ tài chính cần cập nhật PRD và được phê duyệt.

Tài liệu này không xác nhận khả năng thực tế của API mẹ và không thay thế API specification.

## 15. Lịch sử phiên bản

| Phiên bản | Nội dung |
| --- | --- |
| 0.2.1 | Bổ sung History API, bộ lọc, phân trang và đề xuất đồng bộ trạng thái, đối soát hoàn tiền |
| 0.2.0 | Chỉ tạo tài khoản CTV, cấu hình giá riêng theo máy chủ và thanh toán từ ví CTV |
| 0.1.0 | Tổng hợp mô tả ban đầu và các xác nhận bổ sung của Product Owner; tách đề xuất BA và TBD |
