import type { Chapter, LearningPath, PathId } from '../types'

const modules = import.meta.glob<{ default: Chapter }>('./*/ch*.ts', { eager: true })

function chaptersFor(pathId: PathId): Chapter[] {
  return Object.entries(modules)
    .filter(([file]) => file.startsWith(`./${pathId}/`))
    .map(([, module]) => module.default)
    .sort((a, b) => a.number - b.number)
}

export const LEARNING_PATHS: LearningPath[] = [
  {
    id: 'everyday',
    title: 'Path A: Everyday Email Security',
    audience: 'General public and users with little or no cybersecurity experience.',
    description: 'Recognise suspicious messages, understand what an email address really tells you, check links safely and know what to do when something looks wrong.',
    difficulty: 'beginner',
    chapters: chaptersFor('everyday'),
  },
  {
    id: 'foundations',
    title: 'Path B: Cybersecurity Foundations',
    audience: 'Beginners and aspiring cybersecurity learners.',
    description: 'Core security concepts, networking, DNS and SMTP, email infrastructure, and the fundamentals of security operations, indicators of compromise and incident response.',
    difficulty: 'intermediate',
    chapters: chaptersFor('foundations'),
  },
  {
    id: 'soc',
    title: 'Path C: SOC Operations and Email Forensics',
    audience: 'Intermediate and advanced cybersecurity learners.',
    description: 'Email message anatomy and headers, SMTP routing, SPF, DKIM, DMARC and ARC in depth, URL and identity analysis, phishing triage, containment, escalation, MITRE ATT&CK mapping and reporting.',
    difficulty: 'advanced',
    chapters: chaptersFor('soc'),
  },
]

export function getPath(pathId: string): LearningPath | undefined {
  return LEARNING_PATHS.find(path => path.id === pathId)
}

export function getChapter(pathId: string, chapterId: string): Chapter | undefined {
  return getPath(pathId)?.chapters.find(chapter => chapter.id === chapterId)
}

export const ALL_CHAPTERS: Chapter[] = LEARNING_PATHS.flatMap(path => path.chapters)
