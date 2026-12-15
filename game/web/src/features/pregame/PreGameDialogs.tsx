import SystemDialog from '../../SystemDialog';

export type PreGameModalId = 'guide' | 'support' | 'access';

interface PreGameDialogsProps {
  activeModal: PreGameModalId | null;
  onSelect: (modal: PreGameModalId | null) => void;
}

export default function PreGameDialogs({ activeModal, onSelect }: PreGameDialogsProps) {
  if (!activeModal) return null;

  if (activeModal === 'access') {
    return (
      <SystemDialog title="Lệnh Bài Chiến Trường" close={() => onSelect(null)}>
        <p>Đăng nhập bằng tài khoản Google để kiểm tra quyền tham gia Quốc Chiến.</p>
        <p>Nếu tài khoản đang chờ cấp quyền hoặc bị tạm dừng, hãy liên hệ ban điều hành.</p>
        <button type="button" className="button secondary" onClick={() => onSelect('support')}>
          Gặp Quân Sư Hỗ Trợ
        </button>
      </SystemDialog>
    );
  }

  if (activeModal === 'guide') {
    return (
      <SystemDialog title="Binh Thư Tân Thủ" close={() => onSelect(null)}>
        <p>
          Tam Quốc Sát Quốc Chiến là chế độ chiến thuật theo thế lực với cơ chế Chủ tướng – Phó
          tướng (hỗ trợ các thế lực khả dụng, thế lực phụ và Dã Tâm Gia tùy cấu hình bàn chơi).
        </p>
        <p>
          Vào hoặc tạo phòng Quốc Chiến. Khi bắt đầu, chọn một cặp tướng hợp lệ theo luật Quốc Chiến
          từ danh sách được chia, rồi xác nhận vị trí chủ tướng và phó tướng.
        </p>
        <p>
          Trong trận, xem lời nhắc để biết khi nào có thể chọn bài, mục tiêu hoặc dùng kỹ năng.
          Các tướng ẩn sẽ lộ khi được minh trí theo luật.
        </p>
      </SystemDialog>
    );
  }

  return (
    <SystemDialog title="Quân Sư Hỗ Trợ" close={() => onSelect(null)}>
      <p>
        Nếu gặp lỗi khi tải dữ liệu hoặc kết nối máy chủ, hãy kiểm tra mạng rồi bấm thử lại hoặc
        mở lại trò chơi.
      </p>
      <p>
        Khi liên hệ ban điều hành qua cộng đồng Tam Quốc Sát, hãy gửi nội dung lỗi và phiên bản
        hiển thị ở cuối màn hình.
      </p>
    </SystemDialog>
  );
}
