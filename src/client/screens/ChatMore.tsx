import { Icon } from "../Icon";
import { Sheet } from "../Sheet";

type Props = {
  partner: string;
  /** Câu nhớ sẽ gửi; `null` là chưa chọn, bấm vào thì mở bảng chọn. */
  line: string | null;
  /** Đang giữ một lời nhớ chưa gửi: không cho bấm chồng. */
  held: boolean;
  /** `false`: chưa biết server đang có gì, hoặc server bản cũ. */
  daily: boolean;
  /** Dòng nhỏ dưới "Ngày yêu", nếu đã đặt. */
  love: string | null;
  onDaily: () => void; onLove: () => void;
  onPhoto: (file: File) => void; onMiss: () => void; onChangeMiss: () => void; onPrank: () => void; onClose: () => void;
};

/** Bảng "+" ở ô soạn: mỗi việc một dòng có chữ, để không phải đoán hình. */
export function MoreSheet({ partner, line, held, daily, love, onDaily, onLove, onPhoto, onMiss, onChangeMiss, onPrank, onClose }: Props) {
  return (
    <Sheet title="Thêm" onClose={onClose}>
      <div className="more">
        <label className="row">
          <Icon name="photo" />Ảnh
          <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onPhoto(file);
          }} />
        </label>
        <div className="more__pair">
          <button type="button" className="row" disabled={held} onClick={onMiss}>
            <Icon name="heart" /><span className="more__text">Lời nhớ{line && <small>{line}</small>}</span>
          </button>
          {line && <button type="button" className="plain" aria-label="Đổi lời nhớ" onClick={onChangeMiss}>Đổi</button>}
        </div>
        {daily && <button type="button" className="row" onClick={onDaily}><Icon name="ask" /><span className="more__text">Câu hỏi mỗi ngày</span></button>}
        <button type="button" className="row" onClick={onLove}><Icon name="clock" /><span className="more__text">Ngày yêu{love && <small>{love}</small>}</span></button>
        <button type="button" className="row" onClick={onPrank}><Icon name="paw" /><span className="more__text">Quậy máy {partner}</span></button>
      </div>
    </Sheet>
  );
}
