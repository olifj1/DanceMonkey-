// The Capture screen's takes: this project's takes first, then the others; each
// opens its sheet (watch it with play, scrubber, speed and mirror; rename, process
// its video again, delete). Kept apart from editors/capture-editor.js to keep it small.
//   DM.CaptureTakes.init({ list, processVideo, stopCamera }) -> { refresh, takeSheet }
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.UI) return;
  const { el, button, iconButton, row, section, toggle, empty, time } = DM.UI;
  const mb = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`;

  DM.CaptureTakes = {
    init({ list: takesList, processVideo, processPair, stopCamera }) {
      let refreshes = 0; // two refreshes can overlap: only the newest may draw
      let videoById = new Map();
      async function refreshTakes() {
        const my = ++refreshes;
        let rows;
        let videos = [];
        try {
          rows = await DM.Takes.list();
          videos = await DM.Takes.listVideos();
          if (my !== refreshes) return;
        } catch (err) {
          takesList.replaceChildren(el('p', 'hint', 'Takes can’t be saved on this device.'));
          return;
        }
        const waiting = videos.filter((v) => !v.takeId);
        videoById = new Map(videos.map((v) => [v.id, v]));
        if (!rows.length && !waiting.length) {
          takesList.replaceChildren(empty('camera', 'No takes yet. Start the camera and press Record.'));
          return;
        }
        const takeRow = (t) => {
          const kind = t.source === 'bvh' ? 'Mocap' : t.source === 'video' ? 'Video' : t.source === 'multi' ? '2 cameras' : 'Live';
          const play = iconButton('play', `Dance ${t.name}`, (e) => {
            e.stopPropagation();
            takeSheet(t, true);
          });
          const r = row({
            icon: t.source === 'bvh' ? 'file' : t.source === 'video' || t.source === 'multi' ? 'film' : 'camera',
            title: t.name,
            meta: `${kind} · ${time(t.duration)}${t.clip ? ` · bars ${Math.floor(t.clip.from / 4) + 1}–${Math.ceil(t.clip.to / 4)}` : ''}${t.songId ? ' · with music' : ''}${t.videoId && videoById.has(t.videoId) ? (videoById.get(t.videoId).pair ? ' · filmed by 2 phones' : ' · video kept') : ''}`,
            onClick: () => takeSheet(t),
            trail: [play],
          });
          r.classList.add('take-row');
          r.dataset.take = t.id;
          return r;
        };
        // This project's takes first, then the rest.
        const pid = DM.Project.id();
        const project = DM.Project.active();
        const mine = rows.filter((t) => t.projectId && t.projectId === pid);
        const rest = rows.filter((t) => !(t.projectId && t.projectId === pid));
        const parts = waiting.map((v) => {
          const r = row({ icon: 'film', title: v.name, meta: `${v.pair && v.pair.view === 2 ? `Second camera${v.pair.lineup ? (v.pair.lineup.by === 'sound' ? ' · lined up by sound' : ' · lined up by clock') : ''}` : 'Video'} · not processed · ${mb(v.size)}`, onClick: () => videoSheet(v), chevron: true });
          r.classList.add('take-row', 'waiting');
          return r;
        });
        if (project) {
          parts.push(section(project.name));
          if (!mine.length) parts.push(el('p', 'hint', 'No takes for this project yet.'));
          parts.push(...mine.map(takeRow));
          if (rest.length) parts.push(section('Other takes'));
        }
        parts.push(...rest.map(takeRow));
        takesList.replaceChildren(...parts);
      }

      // ---- A take's sheet: watch it (play, scrub, speed, mirror), rename, process again, delete.
      let watching = null; // { take, raf } while a take's sheet is open
      async function takeSheet(t, autoplay) {
        stopCamera();
        if (watching) cancelAnimationFrame(watching.raf);
        const v = t.videoId && videoById.get(t.videoId);
        await App.chooseDance(t.id);
        App.state.playing = false;
        App.state.time = 0;
        App.setPose('dance');
        App.state.playing = false;
        const clip = App.state.clip;
        const song = clip && clip.song && App.state.song && App.state.song.id === clip.song.id ? App.state.song : null;
        watching = { take: t, raf: 0 };

        const playBtn = iconButton('play', 'Play', () => (App.state.playing ? pauseTake() : playTake()), 'btn round primary');
        playBtn.id = 'take-play';
        const scrub = el('input');
        scrub.type = 'range';
        scrub.min = 0;
        scrub.max = (clip ? clip.duration : t.duration).toFixed(2);
        scrub.step = 0.01;
        scrub.value = 0;
        scrub.id = 'take-scrub';
        scrub.setAttribute('aria-label', 'Where in the take');
        const clock = el('span', 'tl-time', '0:00');
        const fillScrub = () => scrub.style.setProperty('--p', `${(Number(scrub.value) / Number(scrub.max)) * 100}%`);
        scrub.addEventListener('input', () => {
          App.state.time = Number(scrub.value);
          if (song) DM.Music.seek(clip.song.start + App.state.time);
          fillScrub();
        });

        async function playTake() {
          if (App.state.time >= clip.duration - 0.05) App.state.time = 0;
          App.setPose('dance');
          if (song) {
            DM.Music.setRate(App.state.speed);
            DM.Music.setLoop(false);
            try {
              await DM.Music.play(clip.song.start + App.state.time);
            } catch (err) {
              /* plays without the music */
            }
          }
          App.state.playing = true;
        }
        function pauseTake() {
          App.state.playing = false;
          if (DM.Music) DM.Music.pause();
        }
        // Keep the button, the slider and the clock in step (written only when they change).
        let shownIcon = '';
        let shownTime = '';
        function tick() {
          if (!watching) return;
          watching.raf = requestAnimationFrame(tick);
          const icon = App.state.playing ? 'pause' : 'play';
          if (icon !== shownIcon) {
            shownIcon = icon;
            playBtn.replaceChildren(DM.Icons.el(icon, 20));
            playBtn.setAttribute('aria-label', App.state.playing ? 'Pause' : 'Play');
          }
          const now = Math.max(0, Math.min(clip.duration, App.state.time));
          const text = `${time(now)} / ${time(clip.duration)}`;
          if (text !== shownTime) {
            shownTime = text;
            clock.textContent = text;
          }
          if (App.state.playing && Math.abs(Number(scrub.value) - now) > 0.04) {
            scrub.value = now.toFixed(2);
            fillScrub();
          }
        }

        DM.Sheet.open({
          id: 'take',
          title: t.name,
          sub: `${t.source === 'bvh' ? 'Mocap' : t.source === 'video' ? 'Video' : 'Live'} take · ${time(t.duration)}${song ? ' · with its music' : ''}`,
          icon: t.source === 'bvh' ? 'file' : t.source === 'video' ? 'film' : 'camera',
          onClose: () => {
            cancelAnimationFrame(watching ? watching.raf : 0);
            watching = null;
            pauseTake();
            App.state.clip = null;
            App.state.dance = 'test';
            App.setPose('stand');
          },
          render(b) {
            const player = el('div', 'take-player');
            const line = el('div', 'take-line');
            line.append(playBtn, scrub);
            player.append(line, clock);
            b.append(player);
            b.append(
              DM.UI.seg([[0.5, '½ speed'], [0.75, '¾ speed'], [1, 'Full speed']], App.state.speed, (val) => {
                App.setSpeed(Number(val));
                if (DM.Music) DM.Music.setRate(App.state.speed);
              }, 'Speed'),
              toggle('Mirror (swap left and right)', App.state.mirror, (on) => App.setMirror(on))
            );
            b.append(section('This take'));
            const r = el('div', 'btn-row');
            r.style.marginTop = '0';
            r.append(
              button('Rename', 'btn', async () => {
                const next = prompt('Name this take', t.name);
                if (next && next.trim()) {
                  await DM.Takes.rename(t.id, next.trim());
                  t.name = next.trim();
                  DM.Sheet.setTitle(t.name);
                  App.emit('takes');
                }
              }, 'pencil'),
              button('Delete', 'btn danger', async () => {
                if (!confirm(`Delete “${t.name}”? This can’t be undone.`)) return;
                DM.Sheet.close();
                await DM.Takes.remove(t.id);
                App.emit('takes');
              }, 'trash')
            );
            b.append(r);
            if (v) {
              b.append(section('Its video'), el('p', 'hint', `The video it was made from is kept (${mb(v.size)}), so it can be processed again with today’s settings.`));
              const extra = el('div', 'take-extra btn-row');
              extra.append(
                button('Process again', 'btn', async () => {
                  DM.Sheet.close();
                  const full = await DM.Takes.getVideo(v.id);
                  if (full) processVideo(full.blob, t.name, { videoId: v.id });
                }, 'refresh'),
                button('Delete the video', 'btn', async () => {
                  if (!confirm('Delete the video? The dance made from it is kept, but it can’t be processed again.')) return;
                  await DM.Takes.removeVideo(v.id);
                  DM.Sheet.close();
                  App.emit('takes');
                }, 'trash')
              );
              b.append(extra);
            }
            fillScrub();
          },
        });
        tick();
        if (autoplay) playTake();
      }

      function videoSheet(v) {
        DM.Sheet.open({
          id: 'video',
          title: v.name,
          sub: `Video · not processed yet · ${mb(v.size)}`,
          icon: 'film',
          render(b) {
            b.append(
              el('p', 'hint', 'Processing tracks every frame carefully and turns the video into a dance. It takes a minute or two.'),
              ...(v.pair
                ? [
                    button('Put both views together', 'btn primary wide', () => {
                      DM.Sheet.close();
                      processPair(v.pair.id, { name: v.name.replace(/ \(second camera\)$/, '') });
                    }, 'wand'),
                    el('p', 'hint', 'Filmed by two phones: putting both views together gives a truer dance (it takes about twice as long). Or process just this one:'),
                  ]
                : []),
              button(v.pair ? 'Process this view only' : 'Process it now', v.pair ? 'btn wide' : 'btn primary wide', async () => {
                DM.Sheet.close();
                const full = await DM.Takes.getVideo(v.id);
                if (full) processVideo(full.blob, v.name, { videoId: v.id });
              }, 'wand'),
              button('Delete the video', 'btn danger wide', async () => {
                if (!confirm(`Delete the video “${v.name}”? This can’t be undone.`)) return;
                await DM.Takes.removeVideo(v.id);
                DM.Sheet.close();
                App.emit('takes');
              }, 'trash')
            );
          },
        });
      }

      return { refresh: refreshTakes, takeSheet };
    },
  };
})();
