import { LANGUAGES, type Lang } from '../lib/i18n';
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
              <div className="settings-label" translate="no">
                Language · اللغة
              </div>
              <div className="settings-desc" translate="no">
                English / العربية
              </div>
            </div>
            <Segmented
              value={settings.language}
              options={LANGUAGES.map((l) => ({ value: l.value, label: l.label }))}
              onChange={(v) => updateSettings({ language: v as Lang })}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
                Sound effects
              </div>
              <div className="settings-desc">Cards, curses and chaos impacts</div>
            </div>
            <Switch
              on={settings.sfx}
              label="Sound effects"
              onChange={(v) => {
                updateSettings({ sfx: v });
              }}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">Music</div>
              <div className="settings-desc">Menu and lobby theme</div>
            </div>
            <Switch
              on={settings.music}
              label="Music"
              onChange={(v) => {
                updateSettings({ music: v });
              }}
            />
          </div>

          <div className="settings-row">
            <div>
              <div className="settings-label">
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
              <div className="settings-label">Music volume</div>
              <div className="settings-desc">{Math.round(settings.musicVolume * 100)}%</div>
            </div>
            <input
              className="slider"
              type="range"
              aria-label="Music volume"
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
              }}
            />
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <Btn variant="ghost" size="small" onClick={() => setScreen('menu')}>
              Back
            </Btn>
            <div className="spacer" />
            <Btn
              variant="lime"
              size="small"
              silent
              onClick={() => audio.play('reward')}
            >
              Test sound
            </Btn>
          </div>
        </Panel>

        <p className="muted center-text" style={{ marginTop: 12 }}>
          Settings are saved on this device.
        </p>
      </div>
    </div>
  );
}
