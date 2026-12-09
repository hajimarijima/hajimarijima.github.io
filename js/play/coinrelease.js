import { coinClient, mountCoinBalance, renderMissions } from './coinpanel.js';

export const releaseTiles = {
  mission: ['scroll-text', 'ミッション'],
  gacha: ['dices', 'ガチャ'],
  room: ['armchair', 'インテリア'],
  wear: ['shirt', '着せ替え'],
};

const frames = {
  gacha: 'gacha_coin.html?mode=gacha',
  room: 'interior.html',
  wear: 'gacha_coin.html?mode=wear',
};

export function mountCoinRelease({ back, config, W, villager, store, who }) {
  const panel = document.createElement('section');
  panel.className = 'card';
  panel.hidden = true;
  back.after(panel);
  const client = coinClient(config, W, () => store.today());
  mountCoinBalance(who.querySelector('.pw-t'), client);
  window.PLAY.coinRelease = {
    client,
    scope: W.mode === 'demo' ? 'demo' : String(villager.key),
    skin: Number(villager.skin) || 0,
  };
  let navigation = 0;
  let busy = null;
  const read = () => busy || (busy = client.call(undefined).finally(() => { busy = null; }));
  read().catch(() => {});

  function close() {
    navigation++;
    panel.hidden = true;
    panel.replaceChildren();
  }

  async function open(page) {
    close();
    const opened = navigation;
    panel.hidden = false;
    panel.textContent = '読み込み中…';
    const current = new URL(location.href);
    current.searchParams.set('tab', page);
    history.replaceState(null, '', current);
    try {
      await read();
      if (opened !== navigation) return;
      if (page === 'mission') {
        await renderMissions(panel, { config, W, client });
        return;
      }
      const frame = document.createElement('iframe');
      frame.title = releaseTiles[page][1];
      frame.src = frames[page];
      frame.style.cssText = 'display:block;width:100%;height:max(650px,calc(100dvh - 155px));border:0;background:transparent';
      panel.replaceChildren(frame);
    } catch {
      if (opened !== navigation) return;
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'btn';
      retry.textContent = 'もう一度読み込む';
      retry.addEventListener('click', () => open(page), { once: true });
      panel.replaceChildren('島コインを読み込めませんでした。', document.createElement('br'), retry);
    }
  }

  return { open, close, client };
}
