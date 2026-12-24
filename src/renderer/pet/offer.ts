// Commit card: shown when Claude's turn changed files (SPEC 4-13). files → message → push.
import type { CommitOffer } from '@shared/types';

const api = window.petApi;
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const KIND = { new: '새 파일', changed: '수정', deleted: '삭제' };
const CLOSE_MS = 5 * 60_000;

const msg = $<HTMLTextAreaElement>('offer-msg');
const note = $('offer-note');
const more = $<HTMLButtonElement>('offer-more');
const go = $<HTMLButtonElement>('offer-go');

let offer: CommitOffer | undefined;
let editing = false;
let busy = '';
let closeTimer: ReturnType<typeof setTimeout> | undefined;

function keepOpen(): void {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => (busy ? keepOpen() : dismiss()), CLOSE_MS);
}
function dismiss(): void {
  if (offer) api.dismissOffer(offer.session);
}

function refresh(): void {
  const o = offer;
  if (!o) return;
  const n = o.files.length;
  const where = o.project ? `[${o.project}] ` : '';
  $('offer-title').textContent = n
    ? `${where}작업 끝! 파일 ${n + o.more}개 바뀜`
    : `${where}커밋 ${o.push?.commits ?? 0}개를 올릴까요?`;
  const lines = n
    ? o.files.map((f) => `${KIND[f.kind]} · ${f.path}`)
    : [`저장소: ${o.push?.url ?? ''}`, `브랜치: ${o.push?.branch ?? ''}`];
  if (o.left) lines.push(`(비밀번호가 있을 수 있는 파일 ${o.left}개는 뺐어요)`);
  if (o.more) lines.push('(파일이 많아서 변경 보기에서 커밋해 주세요)');
  $('offer-detail').textContent = lines.join('\n');
  msg.hidden = !editing;
  msg.disabled = !!busy;
  more.textContent = n ? '변경 보기' : '나중에';
  more.disabled = !!busy;
  go.hidden = !!o.more;
  go.disabled = !!busy || (editing && !msg.value.trim());
  go.textContent = busy || (!n ? '올리기' : editing ? `${n}개 커밋` : '커밋');
}

api.onOffers((list) => {
  const next = list[0];
  $('stage').classList.toggle('has-offer', !!next);
  if (next?.id !== offer?.id || !next?.files.length) {
    editing = false;
    msg.value = '';
    note.textContent = '';
  }
  offer = next;
  if (next) keepOpen();
  else clearTimeout(closeTimer);
  refresh();
});

/** `job` returns what went wrong, or ''. */
async function run(label: string, job: (o: CommitOffer) => Promise<string>): Promise<void> {
  const o = offer;
  if (!o || busy) return;
  busy = label;
  note.textContent = '';
  refresh();
  const error = await job(o).catch((e: unknown) => String(e));
  busy = '';
  if (o.id === offer?.id) note.textContent = error;
  refresh();
}

go.addEventListener('click', () => {
  if (!offer) return;
  const paths = offer.files.map((f) => f.path);
  if (!paths.length) {
    void run('올리는 중…', async (o) => {
      const r = await api.push(o.session);
      return !r || r.ok ? '' : r.error;
    });
  } else if (!editing) {
    void run('메시지 쓰는 중…', async (o) => {
      const r = await api.commitMessage(o.session, paths);
      if (o.id !== offer?.id) return '';
      editing = true;
      msg.value = r.ok ? (r.message ?? '') : '';
      return r.ok ? '' : r.error;
    });
  } else {
    void run('커밋 중…', async (o) => {
      const r = await api.commit(o.session, paths, msg.value);
      return r.ok ? '' : r.error;
    });
  }
});
more.addEventListener('click', () => {
  if (offer?.files.length) api.openChat('changes', offer.session);
  dismiss();
});
$('offer-close').addEventListener('click', dismiss);
msg.addEventListener('input', refresh);
$('offer').addEventListener('input', keepOpen);
$('offer').addEventListener('click', keepOpen);
