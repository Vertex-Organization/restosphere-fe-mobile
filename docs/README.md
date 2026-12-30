# Tài liệu restosphere-fe-mobile

Đặc tả vai trò có màn hình trong repo này:

| File | Vai trò | Màn hình |
| --- | --- | --- |
| [roles/receptionist.md](roles/receptionist.md) | RECEPTIONIST | `src/app/reception/` |
| [roles/waiter.md](roles/waiter.md) | WAITER | `src/app/waiter/` |

Khách, admin, quản lý, bếp, thu ngân nằm ở repo `restophere-fe-web/docs/roles/`.

Tài liệu dùng chung có **một bản gốc duy nhất** ở repo backend, thư mục `restosphere-be-springboot/docs/spec/` (khi ba repo đặt cạnh nhau: `../restosphere-be-springboot/docs/spec/` tính từ gốc repo này):
- `01-roles-permissions.md`: ma trận quyền.
- `02-state-machines.md`: trạng thái và bước chuyển.
- `03-business-rules.md`: con số, công thức tiền, key cài đặt.
- `04-ownership-git.md`: phân công file, quy tắc nhánh.
- `05-preorder-design.md`, `06-agent-tasks.md`, `07-ra-soat-lan-2.md`, `SRS-reverse.md`.

File trong `roles/` là bản sao của `restosphere-be-springboot/docs/spec/roles/`. Sửa bản gốc trước rồi chép lại, để hai nơi không lệch nhau.
