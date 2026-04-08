import { DreamAnalysis } from '@/components/dashboard/student/DreamAnalysis'
import { StudentTopbar } from '@/components/dashboard/student/StudentTopbar'

export default function StudentDreamAnalyzePage() {
  return (
    <div>
      <StudentTopbar
        title="Analyse de rêves"
        description="Décrivez votre rêve pour obtenir une analyse psychologique, un résumé et une vidéo générée par IA."
      />

      <DreamAnalysis />
    </div>
  )
}