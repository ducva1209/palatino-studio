# Palatino Studio

Album ảnh cá nhân kiểu trang ảnh cưới: mở ra là thấy ảnh, lưới masonry, chia theo tháng/năm kèm địa điểm, bấm ảnh để xem toàn màn hình.

- Link: https://ducva1209.github.io/palatino-studio/ (ẩn khỏi công cụ tìm kiếm bằng `robots.txt` + `noindex`; ai có link vẫn xem được)
- Trang tĩnh thuần HTML/CSS/JS trong `site/`, không cần build. Dữ liệu ảnh: `site/photos.json`.

## Cập nhật ảnh

1. Ảnh gốc tải từ Google Photos (mục Địa điểm) nằm ngoài git, trong thư mục harvest: `<place>.json` + `img/<id>.jpg`.
2. Ảnh bị loại sau khi duyệt: `_source/exclude.txt` (không đưa vào git).
3. Chạy:

```bash
python scripts/build_photos.py --gp <thư mục harvest> --tj ../my-travel-journal/public/photos --exclude _source/exclude.txt --out site
```

Script xoay ảnh theo EXIF, bỏ toàn bộ metadata (EXIF/GPS), loại ảnh trùng (dHash) và ảnh độ phân giải thấp, xuất WebP 640px và 1200px (lưới), 2048px (xem toàn màn hình).

4. Xem thử: `python -m http.server 4321 -d site`
5. Deploy: `bash scripts/deploy.sh` (đẩy thư mục `site/` lên nhánh `gh-pages`).
