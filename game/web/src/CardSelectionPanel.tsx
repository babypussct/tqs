import { useEffect, useState } from 'react';
import type { RequestInfo } from './engine/connection';
import type { CardSelectionPrompt, PoxiView } from './engine/cardSelection';
import { useDisplayText } from './engine/displayText';
import RequestDialog from './RequestDialog';
import { userFacingError } from './engine/connectionMessages';
import { DialogCardItem } from './HandCardItem';

export default function CardSelectionPanel({ request, prompt, busy, view, respond }: {
  request: RequestInfo; prompt: CardSelectionPrompt; busy: boolean;
  view: (selected: string[]) => PoxiView;
  respond: (selected: string[], cancel?: boolean) => void;
}) {
  const text = useDisplayText();
  const [selected, setSelected] = useState<string[]>([]);
  useEffect(() => setSelected([]), [prompt]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const expired = request.expiresAt !== null && Math.max(now, Date.now()) >= request.expiresAt;
  let rules: PoxiView = { prompt: prompt.title, selectable: [], feasible: false };
  let error = '';
  if (!expired) {
    try { rules = view(selected); }
    catch (e) { error = userFacingError(e, 'gameplay'); }
  }
  const disabled = busy || expired || !!error;
  return <RequestDialog className="panel request-panel" label="Chọn bài đối thủ"
    focusKey={`${request.requestId}:${request.receivedAt}`} canCancel={prompt.cancelable && !disabled}
    request={request}
    onCancel={() => respond([], true)}>
    <span className="section-label">Chọn bài</span>
    <h2>{prompt.mode === 'single' ? 'Chọn một lá bài' : 'Chọn các lá bài'}</h2>
    <p>{text(rules.prompt) || 'Chọn bài theo yêu cầu của kỹ năng.'}</p>
    <p className="muted">Bài úp được giữ kín. Chỉ bài công khai mới hiện tên.</p>
    {prompt.groups.map((group, i) => <div key={i} role="group" aria-label={text(group.name)} className="sg-card-selection-group">
      <h3>{text(group.name)}</h3>
      <div className="gameplay-options">{group.cards.map((card) => {
        const checked = selected.includes(card.token);
        return <DialogCardItem
          key={card.token}
          card={card}
          name={card.name}
          suit={card.suit}
          number={card.number}
          hidden={card.hidden}
          selected={checked}
          disabled={disabled || (!checked && !rules.selectable.includes(card.token))}
          onClick={() => {
            if (prompt.mode === 'single') respond([card.token]);
            else setSelected(checked ? selected.filter((t) => t !== card.token) : [...selected, card.token]);
          }}
        />;
      })}</div>
    </div>)}
    <div className="request-actions">
      {prompt.mode === 'poxi' && <button className="button primary" type="button"
        disabled={disabled || !rules.feasible} onClick={() => respond(selected)}>Xác nhận chọn bài</button>}
      {prompt.cancelable && <button className="button secondary" type="button"
        disabled={disabled} onClick={() => respond([], true)}>Bỏ qua chọn bài</button>}
    </div>
    {expired && <p role="status">Yêu cầu đã hết thời gian.</p>}
    {error && <p role="alert">{error}</p>}
  </RequestDialog>;
}
