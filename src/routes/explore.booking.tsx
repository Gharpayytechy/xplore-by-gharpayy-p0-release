import { createFileRoute } from '@tanstack/react-router';
import { BookingPage } from '@/features/explore/stay-and-booking';
import { exploreHead } from '@/lib/explore-meta';
import { validateSearch as staySearch } from '@/features/explore/inventory';
export const Route = createFileRoute('/explore/booking')({
validateSearch: (raw:Record<string,unknown>) => ({...staySearch(raw),id:typeof raw['id']==='string'?raw['id']:'',mode:typeof raw['mode']==='string'?raw['mode']:'Stay request'}),
head: () => exploreHead('Review your stay proposal', 'Check dates, monthly PG guidance and terms, then save an unsent plan or contact Gharpayy officially.'),
component: Page
});
function Page(){const search=Route.useSearch();return <BookingPage search={search}/>;}
