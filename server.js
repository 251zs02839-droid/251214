/**
 * MoodLog - 気分＆一言記録Webアプリケーション
 * 概要: ユーザーの気分と一言をサーバー側(JSONファイル)に保存・集計し、
 *       選択された気分に応じたオリジナルアドバイスを自動生成して表示するアプリ。
 */

const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// データを保存するJSONファイルのパス
const DATA_FILE = path.join(__dirname, 'moods.json');

// 起動時にデータファイルが存在しない場合は初期データを作成
if (!fs.existsSync(DATA_FILE)) {
  const initialData = [
    {
      id: '1',
      nickname: '管理人',
      mood: 'motivated',
      comment: 'MoodLogを公開しました！今の気分を記録してみてください。',
      advice: 'やる気満々ですね！今のうちに一番大事なタスクから片付けてしまいましょう！',
      likes: 1,
      createdAt: new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
    }
  ];
  fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2), 'utf8');
}

// フォーム送信データ(URLエンコード)およびJSONを解析するミドルウェア
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// --------------------------------------------------
// ヘルパー関数群
// --------------------------------------------------

// JSONファイルから投稿データを読み込む
function loadPosts() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('データ読み込みエラー:', err);
    return [];
  }
}

// 投稿データをJSONファイルへ保存する
function savePosts(posts) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(posts, null, 2), 'utf8');
  } catch (err) {
    console.error('データ保存エラー:', err);
  }
}

// XSS（クロスサイトスクリプティング）対策のエスケープ処理
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// 【オリジナル機能1】気分に応じた自動アドバイス生成機能
function generateAdvice(mood) {
  const adviceMap = {
    happy: [
      '素晴らしい一日ですね！この調子でやりたいことにどんどん挑戦しましょう。',
      'ポジティブなエネルギーが溢れていますね！その笑顔を周りにもお裾分けしましょう。',
      '最高の気分ですね！今日うまくいったことをメモしておくと後で自信になります。'
    ],
    motivated: [
      'やる気満々ですね！今のうちに一番大事なタスクから片付けてしまいましょう！',
      '集中力が高まっていますね！25分作業＋5分休憩のポモドーロ法もおすすめです。',
      '素晴らしい推進力です！目標に向かって一気に突き進みましょう。'
    ],
    normal: [
      '穏やかな日常が一番です。温かい飲み物でも飲んでリラックスしましょう。',
      'マイペースが一番！焦らず自分のリズムでコツコツ進めていきましょう。',
      '落ち着いた良い状態です。少しストレッチをして気分転換するのもおすすめです。'
    ],
    tired: [
      '今日はよく頑張りましたね。早めに休んでしっかり睡眠をとりましょう！',
      '無理は禁物です。深呼吸して、好きな音楽や動画でゆっくりリフレッシュしましょう。',
      'お疲れさまです！まずは自分をしっかり労わってあげてくださいね。'
    ]
  };

  const list = adviceMap[mood] || adviceMap.normal;
  return list[Math.floor(Math.random() * list.length)];
}

// 気分マスターデータ
const MOOD_LABELS = {
  happy: { emoji: '😄', text: 'ハッピー', color: '#fef08a', border: '#eab308' },
  motivated: { emoji: '🔥', text: 'やる気満々', color: '#fed7aa', border: '#f97316' },
  normal: { emoji: '☕', text: 'ふつう・穏やか', color: '#e0f2fe', border: '#0ea5e9' },
  tired: { emoji: '🛌', text: 'ちょっと疲れ気味', color: '#e9d5ff', border: '#a855f7' }
};

// --------------------------------------------------
// ルーティング設定
// --------------------------------------------------

// 1. トップページ（集計ダッシュボード・投稿フォーム・一覧・検索）
app.get('/', (req, res) => {
  const filterMood = req.query.mood || 'all';
  const keyword = (req.query.q || '').trim();
  const allPosts = loadPosts();

  // サーバー側で気分ごとの投稿数を集計
  const counts = { happy: 0, motivated: 0, normal: 0, tired: 0 };
  allPosts.forEach((post) => {
    if (counts[post.mood] !== undefined) {
      counts[post.mood]++;
    }
  });

  // 気分カテゴリとキーワードによる絞り込み処理
  let filteredPosts = allPosts;
  if (filterMood !== 'all') {
    filteredPosts = filteredPosts.filter((post) => post.mood === filterMood);
  }
  if (keyword !== '') {
    const lowerKw = keyword.toLowerCase();
    filteredPosts = filteredPosts.filter(
      (post) =>
        post.comment.toLowerCase().includes(lowerKw) ||
        post.nickname.toLowerCase().includes(lowerKw)
    );
  }

  // 投稿一覧のHTML生成
  const postsHtml =
    filteredPosts.length === 0
      ? '<p class="empty">該当する記録がありません。新しい気分を投稿してみましょう！</p>'
      : filteredPosts
          .map((post) => {
            const info = MOOD_LABELS[post.mood] || MOOD_LABELS.normal;
            const likesCount = post.likes || 0;
            return `
            <article class="post-card" style="border-left: 6px solid ${info.border};">
              <div class="post-header">
                <span class="mood-badge" style="background:${info.color};">
                  ${info.emoji} ${info.text}
                </span>
                <span class="nickname">${escapeHtml(post.nickname)}</span>
                <span class="date">${escapeHtml(post.createdAt)}</span>
              </div>
              <p class="comment">${escapeHtml(post.comment)}</p>
              <div class="advice-box">
                💡 <strong>サーバーからの一言:</strong> ${escapeHtml(post.advice)}
              </div>
              <div class="post-actions">
                <form action="/like/${escapeHtml(post.id)}" method="POST" style="margin:0;">
                  <button type="submit" class="like-btn">👏 共感した (${likesCount})</button>
                </form>
                <form action="/delete/${escapeHtml(post.id)}" method="POST" style="margin:0;">
                  <button type="submit" class="delete-btn">削除</button>
                </form>
              </div>
            </article>
          `;
          })
          .join('');

  res.send(`
    <!DOCTYPE html>
    <html lang="ja">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>MoodLog - 気分＆一言記録アプリ</title>
      <style>
        * { box-sizing: border-box; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Hiragino Kaku Gothic ProN", "Meiryo", sans-serif;
          background-color: #f1f5f9;
          color: #1e293b;
          margin: 0;
          padding: 20px 16px;
          line-height: 1.6;
        }
        .container { max-width: 740px; margin: 0 auto; }
        header { text-align: center; margin-bottom: 24px; }
        header h1 { margin: 0 0 6px; font-size: 1.9rem; color: #0f172a; }
        header p { margin: 0; color: #475569; font-size: 0.95rem; }
        .card {
          background: #ffffff;
          border-radius: 12px;
          padding: 20px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.05);
          margin-bottom: 20px;
        }
        .section-title { margin: 0 0 12px; font-size: 1.05rem; color: #334155; }
        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
          text-align: center;
        }
        @media (max-width: 600px) {
          .stats-grid { grid-template-columns: repeat(2, 1fr); }
        }
        .stat-item {
          padding: 12px 8px;
          border-radius: 10px;
          font-size: 0.9rem;
          font-weight: 600;
        }
        .stat-num {
          display: block;
          font-size: 1.5rem;
          font-weight: 800;
          margin-top: 4px;
        }
        .form-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }
        @media (max-width: 600px) {
          .form-row { grid-template-columns: 1fr; }
        }
        .form-group { margin-bottom: 14px; }
        label {
          display: block;
          font-weight: 600;
          margin-bottom: 6px;
          font-size: 0.9rem;
        }
        input[type="text"], select, textarea {
          width: 100%;
          padding: 10px 12px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-size: 0.95rem;
          background: #fff;
        }
        input:focus, select:focus, textarea:focus {
          outline: none;
          border-color: #2563eb;
        }
        .submit-btn {
          width: 100%;
          padding: 12px;
          background-color: #2563eb;
          color: #ffffff;
          border: none;
          border-radius: 8px;
          font-size: 1rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.2s;
        }
        .submit-btn:hover { background-color: #1d4ed8; }
        .search-form {
          display: flex;
          gap: 8px;
          margin-bottom: 14px;
        }
        .search-btn {
          padding: 0 16px;
          background: #334155;
          color: #fff;
          border: none;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }
        .filter-bar {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-bottom: 16px;
        }
        .filter-bar a {
          text-decoration: none;
          padding: 6px 14px;
          border-radius: 999px;
          font-size: 0.85rem;
          background: #e2e8f0;
          color: #334155;
          font-weight: 600;
        }
        .filter-bar a.active {
          background: #2563eb;
          color: #ffffff;
        }
        .post-card {
          background: #ffffff;
          border-radius: 10px;
          padding: 16px;
          margin-bottom: 14px;
          box-shadow: 0 1px 4px rgba(0,0,0,0.06);
        }
        .post-header {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          margin-bottom: 8px;
        }
        .mood-badge {
          padding: 3px 10px;
          border-radius: 999px;
          font-size: 0.85rem;
          font-weight: 700;
        }
        .nickname { font-weight: 700; font-size: 0.95rem; }
        .date { font-size: 0.8rem; color: #64748b; margin-left: auto; }
        .comment {
          margin: 8px 0;
          font-size: 1rem;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .advice-box {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          padding: 10px 12px;
          border-radius: 8px;
          font-size: 0.88rem;
          color: #334155;
          margin-top: 10px;
        }
        .post-actions {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: 12px;
        }
        .like-btn {
          background: #eff6ff;
          border: 1px solid #bfdbfe;
          color: #1d4ed8;
          padding: 5px 12px;
          border-radius: 6px;
          cursor: pointer;
          font-size: 0.85rem;
          font-weight: 600;
        }
        .like-btn:hover { background: #dbeafe; }
        .delete-btn {
          background: transparent;
          border: 1px solid #fecaca;
          color: #dc2626;
          padding: 5px 10px;
          border-radius: 6px;
          cursor: pointer;
          font-size: 0.8rem;
        }
        .delete-btn:hover { background: #fef2f2; }
        .empty {
          text-align: center;
          color: #64748b;
          padding: 24px;
          background: #fff;
          border-radius: 10px;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <header>
          <h1>🌈 MoodLog</h1>
          <p>今の気分と一言を記録すると、サーバーがあなたにぴったりのメッセージを返します</p>
        </header>

        <!-- 気分ごとの集計ダッシュボード -->
        <section class="card">
          <h2 class="section-title">📊 みんなの気分集計</h2>
          <div class="stats-grid">
            <div class="stat-item" style="background:#fef08a;">
              😄 ハッピー <span class="stat-num">${counts.happy}</span>
            </div>
            <div class="stat-item" style="background:#fed7aa;">
              🔥 やる気満々 <span class="stat-num">${counts.motivated}</span>
            </div>
            <div class="stat-item" style="background:#e0f2fe;">
              ☕ ふつう <span class="stat-num">${counts.normal}</span>
            </div>
            <div class="stat-item" style="background:#e9d5ff;">
              🛌 疲れ気味 <span class="stat-num">${counts.tired}</span>
            </div>
          </div>
        </section>

        <!-- 新規投稿フォーム -->
        <section class="card">
          <h2 class="section-title">✏️ 今の気分を記録する</h2>
          <form action="/post" method="POST">
            <div class="form-row">
              <div class="form-group">
                <label for="nickname">ニックネーム（省略可）</label>
                <input type="text" id="nickname" name="nickname" placeholder="例：たろう" maxlength="20" />
              </div>
              <div class="form-group">
                <label for="mood">今の気分</label>
                <select id="mood" name="mood">
                  <option value="happy">😄 ハッピー</option>
                  <option value="motivated">🔥 やる気満々</option>
                  <option value="normal">☕ ふつう・穏やか</option>
                  <option value="tired">🛌 ちょっと疲れ気味</option>
                </select>
              </div>
            </div>
            <div class="form-group">
              <label for="comment">今日の一言メモ *</label>
              <textarea id="comment" name="comment" rows="2" placeholder="今やっていることや気持ちを書いてみよう" required maxlength="200"></textarea>
            </div>
            <button type="submit" class="submit-btn">記録してアドバイスをもらう</button>
          </form>
        </section>

        <!-- キーワード検索＆気分絞り込み -->
        <form action="/" method="GET" class="search-form">
          <input type="hidden" name="mood" value="${escapeHtml(filterMood)}" />
          <input type="text" name="q" value="${escapeHtml(keyword)}" placeholder="キーワードで記録を検索..." />
          <button type="submit" class="search-btn">検索</button>
        </form>

        <nav class="filter-bar">
          <a href="/?mood=all" class="${filterMood === 'all' ? 'active' : ''}">すべて (${allPosts.length})</a>
          <a href="/?mood=happy" class="${filterMood === 'happy' ? 'active' : ''}">😄 ハッピー</a>
          <a href="/?mood=motivated" class="${filterMood === 'motivated' ? 'active' : ''}">🔥 やる気満々</a>
          <a href="/?mood=normal" class="${filterMood === 'normal' ? 'active' : ''}">☕ ふつう</a>
          <a href="/?mood=tired" class="${filterMood === 'tired' ? 'active' : ''}">🛌 疲れ気味</a>
        </nav>

        <!-- 投稿一覧 -->
        <section>
          ${postsHtml}
        </section>
      </div>
    </body>
    </html>
  `);
});

// 2. 新規投稿の保存処理
app.post('/post', (req, res) => {
  const { nickname, mood, comment } = req.body;

  if (!comment || comment.trim() === '') {
    return res.redirect('/');
  }

  const posts = loadPosts();
  const newPost = {
    id: Date.now().toString(),
    nickname: nickname && nickname.trim() !== '' ? nickname.trim() : '匿名さん',
    mood: MOOD_LABELS[mood] ? mood : 'normal',
    comment: comment.trim(),
    advice: generateAdvice(mood),
    likes: 0,
    createdAt: new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
  };

  posts.unshift(newPost);
  savePosts(posts);
  res.redirect('/');
});

// 3. 【オリジナル機能2】共感（いいね）カウントの加算処理
app.post('/like/:id', (req, res) => {
  const targetId = req.params.id;
  const posts = loadPosts();
  const target = posts.find((post) => post.id === targetId);

  if (target) {
    target.likes = (target.likes || 0) + 1;
    savePosts(posts);
  }
  res.redirect('/');
});

// 4. 投稿の削除処理
app.post('/delete/:id', (req, res) => {
  const targetId = req.params.id;
  const posts = loadPosts();
  const updatedPosts = posts.filter((post) => post.id !== targetId);

  savePosts(updatedPosts);
  res.redirect('/');
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
```
