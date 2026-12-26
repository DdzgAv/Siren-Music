import { useRouter } from 'vue-router'
import { stageTake, type KaraokeTake } from '@/services/karaoke-take'

export function useMixPage() {
  const router = useRouter()
  return (take: KaraokeTake) => {
    stageTake(take)
    void router.push('/karaoke/mix')
  }
}
