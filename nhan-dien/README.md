# TOTY Nhận diện hàng

Web app soi camera để biết món hàng là gì, mã nào. Có hộp hay không hộp đều được. Chạy trên iPhone (Safari), Android (Chrome) và máy tính; cài lên màn hình chính như app thường.

- Nhận diện chạy ngay trên máy. Ảnh camera không gửi đi đâu, mất mạng vẫn dùng được sau lần mở đầu.
- Danh mục, vector mẫu và ảnh mẫu trong `du-lieu/` đã mã hoá AES-256, phải có mã truy cập mới mở được. Không ghi mã truy cập vào kho mã nguồn này.

Ba kiểu soi, đổi bằng nút ngay dưới khung ngắm:

- **Nguyên món**: nhận món hàng bằng hình, kèm đọc mã vạch nếu thấy tem.
- **Vài mảnh**: hàng vỡ, thiếu, mất hộp. Soi từng mảnh một, mỗi góc mới được cộng dồn, app xếp hạng các mã kèm phần trăm chứ không tự chốt. Bấm chọn đúng mã thì máy nhớ các mảnh đó.
- **Quét mã**: chỉ đọc QR và barcode, nghỉ phần nhận hình nên nhanh. Mã của hàng trong danh mục thì ra món và ghi vào Đã nhận; mã khác (link, vận đơn, mã vạch lạ) thì hiện nội dung để chép, mở link hoặc gán cho một mã hàng. Đọc được cả từ ảnh có sẵn.

Nút "Mọi hãng" ở góc trên thu hẹp phạm vi tìm: một hãng, một dòng, hoặc danh sách mã dán từ Sheet (đơn đang chờ trả). Càng ít mã phải so càng dễ trúng. Món giống hẳn một mã ngoài phạm vi thì app báo ra thay vì chốt bừa.

## Cách nhận

1. **Mã vạch** trên tem TOTY, mã vạch gốc của hãng có sẵn trong dữ liệu (từ bản 2026-12-26.3), hoặc mã vạch gốc máy đã học: chắc chắn, dùng trước.
2. **Hình**: mô hình TinyViT-11M đã tinh chỉnh bằng ảnh sản phẩm TOTY biến khung hình thành vector 256 chiều, so với vector mẫu của mọi mã. Chắc thì tự chốt, chưa chắc thì đưa các mã gần nhất để người bấm chọn. Từ bản 28.1 mỗi vòng soi ba khung cắt (đầy, 78%, 55% khung ngắm), chấm điểm riêng rồi mỗi mã lấy khung thấy giống nhất, nên món nhỏ cầm xa vẫn nhận được.
   - **Món bên trong hộp**: ngoài vector của cả ảnh, app còn có vector của từng món tách riêng (từng nhân vật hộp mù, từng con quay, tay phóng). Cầm rời một món thì app ra mã của hộp chứa nó, kèm hình và tên món. Món có trong nhiều mã thì app báo "Đã nhận ra" kèm tên món, rồi đưa các mã để người bấm chọn, không tự ghi.
   - **Mẫu cùng dòng mà TOTY chưa có mã**: kho riêng `ngoai-*.bin` giữ hình các dòng hàng cùng hãng hoặc cùng nhân vật với hàng đang bán nhưng chưa có trong product list. Soi trúng thì app báo "Chưa có mã TOTY", nói là dòng gì và gần với mã nào; không bao giờ tự chốt, không ghi vào Đã nhận, không xét khi đang chọn phạm vi hoặc soi Vài mảnh. Khi TOTY nhập về và có mã thì nối bằng `noiNgoai` trong công cụ cập nhật, không phải tìm lại ảnh.
3. **Chữ trên hộp**: hình chưa đủ chắc thì đọc chữ trên vỏ hộp (tên hãng, IP, tên dòng, số model) rồi cộng vào điểm. Hộp mới chưa có ảnh mẫu vẫn ra được đúng dòng hàng và danh sách mã của dòng đó.
4. **Dạy máy**: mỗi lần bấm Đúng hoặc chọn lại mã, máy nhớ thêm góc nhìn đó (và mã vạch lạ vừa thấy trên hộp). Góc đã dạy giữ trên máy kèm một ảnh nhỏ 224×224, nên đổi mô hình vẫn dùng tiếp được; chỉ ra khỏi máy khi người dùng bấm Xuất.

## Các tệp

| Tệp | Việc |
|---|---|
| `index.html`, `app.css`, `app.js` | Giao diện |
| `loi/nhan-dien.js` | Lõi nhận diện, dùng lại được cho app khác |
| `loi/tho-hinh.js`, `loi/tho-ma-vach.js` | Hai tiến trình chạy nền: hình (kèm đọc chữ), và QR + mã vạch |
| `loi/doc-chu.js`, `loi/tra-chu.js` | Dò và đọc chữ trên hộp; khớp chữ với tên hàng, hãng, IP |
| `du-lieu/` | Dữ liệu đã mã hoá, `phien-ban.json` ghi ngày product list; `goc-*.bin` là vector từng góc của ảnh mẫu, chỉ tải khi dùng Vài mảnh; `trong-*.bin` là vector và tên các món bên trong hộp, `trong-anh-*.bin` là hình nhỏ của chúng; `ngoai-*.bin` và `ngoai-anh-*.bin` là các mẫu chưa có mã |
| `ort/`, `zxing/`, `font/`, `loi/ma-qr.mjs` | Thư viện ngoài: ONNX Runtime Web (MIT), zxing-wasm (MIT), Be Vietnam Pro (OFL), qrcode-generator (MIT) |
| `du-lieu/chu-do-*.onnx`, `du-lieu/chu-doc-*.onnx` | Mô hình đọc chữ PP-OCR (Apache-2.0), đã rút gọn bảng ký tự và nén 8 bit |
| `sw.js` | Giữ app trên máy, bật chạy nhiều luồng |

Sửa bất kỳ tệp giao diện nào thì đổi số `BAN` ở đầu `sw.js`, nếu không máy nhân viên vẫn dùng bản cũ.

## Lên bản mới (từ bản 2026-12-28.1)

- Mở app, quay lại app, hoặc mỗi 15 phút khi đang mở: app hỏi máy chủ, tải ngầm bản mới, soát đủ số byte từng tệp rồi mới ghi nhận. Lúc rảnh tay (không mở hộp thoại, không gõ chữ, không soi dở vài mảnh) thì tự nạp lại trang đúng một lần. Mất mạng thì chạy bản đang có.
- Góc dưới màn hình soi luôn ghi đang chạy bản nào. Bấm vào đó để hỏi bản mới ngay.
- Máy còn giữ vỏ app trước bản 28.1 thì `sw.js` mới tự nạp lại trang giúp ở lần mở kế tiếp.
- Vỏ mới chờ ở trạng thái `waiting` cho tới khi trang nhắn `nhay`; đừng gọi `skipWaiting()` vô điều kiện, vì trang đang chạy có thể nhận nhầm tệp của bản sau.

## Báo app nhận sai

Mã khác → "App nhận sai? Gửi ảnh báo lỗi": app gói khung camera đang thấy cùng số liệu (bản dữ liệu, trạng thái, điểm của 6 mã đầu, độ sáng, camera) thành một tấm ảnh để gửi đi. Ảnh chỉ rời máy khi người dùng bấm Gửi, và không chứa mã truy cập.

## Nối vào máy quét ra/vào sau này

```js
import { NhanDien } from './loi/nhan-dien.js';
const nd = new NhanDien();
await nd.mo(maTruyCap);
nd.addEventListener('nhan', e => {
  const { ma, nguon, doTin, luc, sp, trong } = e.detail;   // nguon: 'vach' | 'hinh' | 'chu' (hình + chữ); doTin: 0–1; trong: món bên trong hộp vừa thấy { ten }, nếu có
  ghiPhieu({ ma, huong: 'ra', luc });               // phần này viết sau
});
nd.batDau(video, () => ({ x, y, w, h }));           // khung ngắm theo điểm ảnh của video
nd.cheDoMa(true);                                   // chỉ quét QR và barcode; mã nào cũng phát sự kiện 'ma' { t, f, kieu, sp }
```
