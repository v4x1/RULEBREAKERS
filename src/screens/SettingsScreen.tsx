import { useStore } from '../lib/store';
import { audio } from '../lib/audio';
import { Ambient, Btn, Logo, Panel, Segmented, Switch } from '../components/ui';

export function SettingsScreen() {
  const { settings, updateSettings, setScreen } = useStore();

  return (
    <div className="screen">
      <Ambient />
      <div className="screen-inner" style={{ maxWidth: 620 }}>
        <Logo small onClick={() => setScreen('menu')} />

        <Panel style={{ marginTop: 12 }}>
          <div className="panel-top">
            <h2 className="panel-title">Settings</h2>
            <Btn variant="ghost" size="tiny" onClick={() => setScreen('menu')}>
              ✕
            </Btn>
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-lime" aria-hidden="true">♫</span>
                Music
              </div>
              <div className="settings-desc">Playful looping cartoon soundtrack</div>
            </div>
            <Switch
              on={settings.music}
              label="Music"
              onChange={(v) => {
                updateSettings({ music: v });
                if (v) audio.startMusic();
                audio.play('click');
              }}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-pink" aria-hidden="true">✦</span>
                Sound effects
              </div>
              <div className="settings-desc">Cards, curses and chaos impacts</div>
            </div>
            <Switch
              on={settings.sfx}
              label="Sound effects"
              onChange={(v) => {
                updateSettings({ sfx: v });
                if (v) audio.play('click');
              }}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-blue" aria-hidden="true">✧</span>
                Animations
              </div>
              <div className="settings-desc">Card flights, flips and shatter effects</div>
            </div>
            <Switch
              on={settings.animations}
              label="Animations"
              onChange={(v) => updateSettings({ animations: v })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-purple" aria-hidden="true">☾</span>
                Reduced motion
              </div>
              <div className="settings-desc">Calms the logo and all transitions</div>
            </div>
            <Switch
              on={settings.reducedMotion}
              label="Reduced motion"
              onChange={(v) => updateSettings({ reducedMotion: v })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-lime" aria-hidden="true">◍</span>
                Master volume</div>
              <div className="settings-desc">{Math.round(settings.masterVolume * 100)}%</div>
            </div>
            <input
              className="slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => updateSettings({ masterVolume: Number(e.target.value) })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-pink" aria-hidden="true">♫</span>
                Music volume</div>
              <div className="settings-desc">{Math.round(settings.musicVolume * 100)}%</div>
            </div>
            <input
              className="slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-blue" aria-hidden="true">✦</span>
                Effects volume</div>
              <div className="settings-desc">{Math.round(settings.sfxVolume * 100)}%</div>
            </div>
            <input
              className="slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => updateSettings({ sfxVolume: Number(e.target.value) })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-purple" aria-hidden="true">!</span>
                Tooltips
              </div>
              <div className="settings-desc">Hover hints on cards and rules</div>
            </div>
            <Switch
              on={settings.showTooltips}
              label="Tooltips"
              onChange={(v) => updateSettings({ showTooltips: v })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                <span className="settings-icon tone-lime" aria-hidden="true">⤢</span>
                Interface scale
              </div>
              <div className="settings-desc">Sizing of cards on the table</div>
            </div>
            <Segmented
              value={settings.cardScale}
              options={[
                { value: 'compact', label: 'Compact' },
                { value: 'normal', label: 'Normal' },
                { value: 'large', label: 'Large' },
              ]}
              onChange={(v) => {
                updateSettings({ cardScale: v as 'compact' | 'normal' | 'large' });
                audio.play('click');
              }}
            />
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <Btn variant="ghost" size="small" onClick={() => setScreen('menu')}>
              ← Back
            </Btn>
            <div className="spacer" />
            <Btn
              variant="lime"
              size="small"
              onClick={() => audio.play('win')}
            >
              Test sound
            </Btn>
          </div>
        </Panel>

        <p className="muted center-text" style={{ marginTop: 12 }}>
          Settings are saved on this device. Defaults keep the full cartoon experience on.
        </p>
      </div>
    </div>
  );
}
