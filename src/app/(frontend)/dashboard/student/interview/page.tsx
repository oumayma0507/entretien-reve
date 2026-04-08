import { BigFiveInterview } from '@/components/dashboard/student/BigFiveInterview'
import { StudentTopbar } from '@/components/dashboard/student/StudentTopbar'

export default function StudentInterviewPage() {
  return (
    <div>
      <StudentTopbar
        title="Entretien Big Five"
        description="Participez à une séance d'entretien guidée par l'IA pour découvrir votre profil de personnalité OCEAN."
      />

      <BigFiveInterview />
    </div>
  )
}