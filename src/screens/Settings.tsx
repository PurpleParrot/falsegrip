import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { IconBack } from '../components/Icons'
import { NumInput } from '../components/NumInput'
import { downloadBackup } from '../backup'
import { Sheet } from '../components/Sheet'
import { db, parseBackup, saveSettings, type Backup } from '../db'
import { mergeBackup, overwriteWithBackup, restoreSnapshot, type ImportResult } from '../importBackup'
import { fmtDate, fmtTime } from '../format'
import { useSettings } from '../hooks'
import { t } from '../i18n'
import { CHANGE_METRICS } from '../model'
import { goBack } from '../router'
import { applyTheme, storedTheme, THEMES } from '../theme'

export function Settings() {
  const s = useSettings()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [pending, setPending] = useState<Backup | null>(null)
  const [busy, setBusy] = useState(false)
  const [shareMsg, setShareMsg] = useState('')
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const snapshot = useLiveQuery(() => db.snapshots.get('pre-import'), [])

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
  }, [])

  return (
    <div className="screen">
      <header className="topbar">
        <button className="icon-btn" onClick={() => goBack('/')} aria-label={t('common.back')}>
          <IconBack />
        </button>
        <h1 className="grow">{t('settings.title')}</h1>
      </header>
      <div className="form pad-x">
        <h2 className="settings-group">{t('settings.group.look')}</h2>
        <div className="field">
          <div className="theme-picker">
            {THEMES.map((th) => {
              const on = (s.theme ?? storedTheme()) === th.id
              return (
                <button
                  key={th.id}
                  className={`theme-opt ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => {
                    applyTheme(th.id)
                    void saveSettings({ theme: th.id })
                  }}
                >
                  <span className="theme-swatch" style={{ background: th.bg }}>
                    <i style={{ background: th.surface }} />
                    <b style={{ background: th.accent }} />
                  </span>
                  <span>{t(`theme.${th.id}`)}</span>
                </button>
              )
            })}
          </div>
        </div>

        <h2 className="settings-group">{t('settings.group.training')}</h2>
        <div className="field">
          <span>{t('settings.suggestions')}</span>
          <div className="segmented">
            <button className={s.suggestionSource === 'last' ? 'on' : ''} onClick={() => saveSettings({ suggestionSource: 'last' })}>
              {t('settings.suggestions.last')}
            </button>
            <button className={s.suggestionSource === 'targets' ? 'on' : ''} onClick={() => saveSettings({ suggestionSource: 'targets' })}>
              {t('settings.suggestions.targets')}
            </button>
          </div>
        </div>

        <div className="field">
          <span>{t('settings.change')}</span>
          <div className="segmented">
            {CHANGE_METRICS.map((m) => (
              <button key={m} className={(s.changeMetric ?? 'volume') === m ? 'on' : ''} onClick={() => saveSettings({ changeMetric: m })}>
                {t(`settings.change.${m}`)}
              </button>
            ))}
          </div>
          <small className="muted">{t(`settings.changeHint.${s.changeMetric ?? 'volume'}`)}</small>
        </div>

        <h2 className="settings-group">{t('settings.group.profile')}</h2>
        <label>
          <span>{t('settings.username')}</span>
          <input
            className="text"
            defaultValue={s.username ?? ''}
            key={s.username ?? ''}
            placeholder={t('settings.usernamePlaceholder')}
            autoCapitalize="none"
            autoCorrect="off"
            onBlur={(e) => {
              const v = e.target.value.trim()
              if (v !== (s.username ?? '')) void saveSettings({ username: v || undefined })
            }}
          />
          <small className="muted">{t('settings.usernameHint')}</small>
        </label>

        <label>
          <span>{t('settings.bodyweight')}</span>
          <NumInput className="text" value={s.bodyweight} decimal placeholder="–" onChange={(n) => saveSettings({ bodyweight: n })} />
          <small className="muted">{t('settings.bodyweightHint')}</small>
        </label>

        <div className="field row-between">
          <span>{t('settings.unit')}</span>
          <strong>kg</strong>
        </div>

        <h2 className="settings-group">{t('settings.group.data')}</h2>
        <div className="field">
          <p className="muted small">{t('settings.backupHint')}</p>
          <button
            className="btn primary block"
            onClick={() => void downloadBackup()}
          >
            {t('settings.export')}
          </button>
          <p className="muted small">{s.lastBackupAt ? t('settings.lastBackup', { date: fmtDate(s.lastBackupAt) }) : t('settings.noBackup')}</p>
          <button className="btn block" onClick={() => fileRef.current?.click()}>
            {t('settings.import')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              setMsg('')
              try {
                setPending(parseBackup(await f.text()))
              } catch {
                setMsg(t('settings.importError'))
              }
            }}
          />
          {snapshot && (
            <>
              <button
                className="btn block"
                disabled={busy}
                onClick={async () => {
                  if (!confirm(t('settings.restoreConfirm', { date: `${fmtDate(snapshot.createdAt)}, ${fmtTime(snapshot.createdAt)}` }))) return
                  setBusy(true)
                  try {
                    await restoreSnapshot()
                    setMsg(t('settings.restored'))
                  } catch {
                    setMsg(t('settings.importError'))
                  }
                  setBusy(false)
                }}
              >
                {t('settings.restore')}
              </button>
              <p className="muted small">{t('settings.restoreHint', { date: `${fmtDate(snapshot.createdAt)}, ${fmtTime(snapshot.createdAt)}` })}</p>
            </>
          )}
          {msg && <p className="accent small">{msg}</p>}
        </div>

        <Sheet open={!!pending} onClose={() => !busy && setPending(null)} title={t('import.title')}>
          {pending && (
            <div className="form">
              <p className="muted small">
                {t('import.info', {
                  date: fmtDate(pending.exportedAt),
                  n: (pending.sessions ?? []).filter((x) => !x.deletedAt).length,
                })}
                {pending.user ? ' ' + t('import.from', { user: pending.user }) : ''}
              </p>
              {pending.user && s.username && pending.user.trim().toLowerCase() !== s.username.trim().toLowerCase() && (
                <p className="warn small">{t('import.otherUser', { user: pending.user, me: s.username })}</p>
              )}
              <p>{t('import.question')}</p>
              <button
                className="btn primary block"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const r: ImportResult = await mergeBackup(pending)
                    setMsg(t('import.merged', { added: r.added, updated: r.updated, skipped: r.skipped }))
                  } catch {
                    setMsg(t('settings.importError'))
                  }
                  setBusy(false)
                  setPending(null)
                }}
              >
                {t('import.merge')}
              </button>
              <p className="muted small">{t('import.mergeHint')}</p>
              <button
                className="btn danger-outline block"
                disabled={busy}
                onClick={async () => {
                  if (!confirm(t('import.overwriteConfirm'))) return
                  setBusy(true)
                  try {
                    const r = await overwriteWithBackup(pending)
                    setMsg(t('import.overwritten', { n: r.added }))
                  } catch {
                    setMsg(t('settings.importError'))
                  }
                  setBusy(false)
                  setPending(null)
                }}
              >
                {t('import.overwrite')}
              </button>
              <p className="muted small">{t('import.overwriteHint')}</p>
              <button className="btn ghost block" disabled={busy} onClick={() => setPending(null)}>
                {t('common.cancel')}
              </button>
            </div>
          )}
        </Sheet>

        <div className="field">
          <span>{t('settings.storage')}</span>
          <p className="muted small">{persisted ? t('settings.persisted') : t('settings.notPersisted')}</p>
        </div>

        <div className="card notice">
          <strong>{t('settings.dataWarningTitle')}</strong>
          <p className="small">{t('settings.dataWarning')}</p>
        </div>

        <h2 className="settings-group">{t('settings.group.app')}</h2>
        <button
          className="btn block"
          onClick={async () => {
            const url = location.origin + import.meta.env.BASE_URL
            try {
              await navigator.clipboard.writeText(url)
            } catch {
              // fallback for insecure contexts / old browsers
              const ta = document.createElement('textarea')
              ta.value = url
              document.body.appendChild(ta)
              ta.select()
              document.execCommand('copy')
              ta.remove()
            }
            setShareMsg(t('settings.shareCopied'))
            setTimeout(() => setShareMsg(''), 2500)
          }}
        >
          {t('settings.share')}
        </button>
        {shareMsg && <p className="accent small center">{shareMsg}</p>}

        <p className="muted small center">
          Falsegrip · {t('settings.version')} {__APP_VERSION__}
        </p>
      </div>
    </div>
  )
}
