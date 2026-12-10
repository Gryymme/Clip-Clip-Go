import {SetupDialog} from './companion/CompanionPanel';
import History from './history/History';
import { useEffect, useReducer, useRef, useState } from 'react';
import Queue from './queue/Queue';
import Downloader from './downloader/Downloader';
import { useDownloader } from './downloader/useDownloader';
import Settings from './components/Settings';
import {useCompanion} from './companion/useCompanion';
import Converter from './converter/Converter';
import MergePdf from './converter/MergePdf';
import SplitPdf, {useSplitPdf} from './converter/SplitPdf';
import {SignPdfPage, useSignPdfSelection} from './sign-pdf/SignPdfPage';
import ImagesToPdf from './converter/ImagesToPdf';
import AppShell from './components/AppShell';
import { isFeaturePage, type PageName } from './navigation';
import { initialSelection, selectionReducer } from './converter/selection';
import { useConversion } from './converter/useConversion';
import FeatureResult from './queue/FeatureResult';

export default function App() {
  const [activePage, setActivePage] = useState<PageName>('History');
  const [browserSetup,setBrowserSetup]=useState(false);
  const [selection, dispatchSelection] = useReducer(selectionReducer, initialSelection);
  const selectionBusy = useRef(false);
  const signPdf = useSignPdfSelection();
  const splitPdf = useSplitPdf();
  // Lives above page destinations: switching pages never resets either workflow.
  const conversion = useConversion(selection, dispatchSelection, activePage === 'Images to PDF');
  const companion=useCompanion();
  const download = useDownloader(Boolean(conversion.engine?.ready),companion.status.candidate?.id);
  useEffect(()=>{if(companion.status.candidate)setActivePage('Downloader');},[companion.status.candidate?.id]);
  return <AppShell activePage={activePage} onNavigate={setActivePage}>
    {isFeaturePage(activePage) && <FeatureResult key={activePage} type={activePage}/>}
    {activePage === 'Downloader' ? <Downloader controller={download} companion={companion} onBrowserSetup={()=>setBrowserSetup(true)} />
      : activePage === 'Converter' ? <Converter state={selection} dispatch={dispatchSelection} busy={selectionBusy} conversion={conversion} />
      : activePage === 'Images to PDF' ? <ImagesToPdf conversion={conversion} selecting={selection.selecting} />
      : activePage === 'Merge PDF' ? <MergePdf conversion={conversion} selecting={selection.selecting} />
      : activePage === 'Split PDF' ? <SplitPdf controller={splitPdf} />
      : activePage === 'Sign PDF' ? <SignPdfPage selection={signPdf} />
      : activePage === 'Queue' ? <Queue />
      : activePage === 'History' ? <History />
      : <Settings companion={companion} />}
    {browserSetup&&<SetupDialog controller={companion} onClose={()=>setBrowserSetup(false)}/>}
  </AppShell>;
}
