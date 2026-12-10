'use client'

import type { ReactNode } from 'react'
import type { AppId } from './apps'
import { cameraApp } from './CameraApp'
import { ChatRoom, Channels } from './ChatApp'
import { ProfileCard, ProfileStats } from './ProfileApp'
import { projectsApp } from './ProjectsApp'
import { BookletContents, ResumeEntryInfo } from './ResumeApp'
import { AppTop } from './screen'
import { SettingInfo, SettingsList } from './SettingsApp'
import { shelfApp } from './ShelfApp'
import { NowPlayingCard, SoundLists } from './SoundApp'

/**
 * What every open app is handed. One selection index covers every app that
 * has one (a card, a photo, a shelf item), and it resets on each launch.
 */
export interface ScreenCtx {
  sel: number
  setSel: (index: number) => void
  back: () => void
}

/** An app is just what goes on each screen. */
export interface Screen {
  top: (c: ScreenCtx) => ReactNode
  bottom: (c: ScreenCtx) => ReactNode
}

/**
 * What each app puts on its two screens. Typed over every `AppId`, so an app
 * added to the registry without a screen here is a compile error rather than
 * a START press that opens onto nothing. The list apps are declared in their
 * own files through listApp (ListApp.tsx); the rest draw their screens here.
 */
export const SCREENS: Record<AppId, Screen> = {
  profile: {
    top: () => (
      <AppTop>
        <ProfileCard />
      </AppTop>
    ),
    bottom: c => <ProfileStats onBack={c.back} />,
  },
  projects: projectsApp,
  camera: cameraApp,
  sound: {
    top: () => (
      <AppTop>
        <NowPlayingCard />
      </AppTop>
    ),
    bottom: c => <SoundLists onBack={c.back} />,
  },
  shelf: shelfApp,
  chat: {
    top: () => (
      <AppTop>
        <ChatRoom />
      </AppTop>
    ),
    bottom: c => <Channels selected={c.sel} onSelect={c.setSel} onBack={c.back} />,
  },
  resume: {
    top: c => (
      <AppTop>
        <ResumeEntryInfo index={c.sel} />
      </AppTop>
    ),
    bottom: c => <BookletContents selected={c.sel} onSelect={c.setSel} onBack={c.back} />,
  },
  settings: {
    top: c => (
      <AppTop>
        <SettingInfo index={c.sel} />
      </AppTop>
    ),
    bottom: c => <SettingsList selected={c.sel} onSelect={c.setSel} onBack={c.back} />,
  },
}
