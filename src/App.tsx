import React, { Suspense, lazy } from 'react'
import { EditorProvider, useEditor } from './context/EditorContext.tsx'
import TopBar from './components/TopBar.tsx'
import TreePanel from './components/TreePanel.tsx'
import PreviewPanel from './components/PreviewPanel.tsx'
import InspectorPanel from './components/InspectorPanel.tsx'
import Modal from './components/Modal.tsx'

// La exportación (GIF y codificación de video) pesa más que el resto de la app:
// se descarga recién la primera vez que se abre.
const ExportModal = lazy(() => import('./components/ExportModal.tsx'))

function LazyExportModal(): React.ReactElement | null {
  const { exportModalOpen } = useEditor()
  if (!exportModalOpen) return null
  return <Suspense fallback={null}><ExportModal /></Suspense>
}

export default function App(): React.ReactElement {
  return (
    <EditorProvider>
      <TopBar />
      <div className="workspace">
        <TreePanel />
        <PreviewPanel />
        <InspectorPanel />
      </div>
      <Modal />
      <LazyExportModal />
    </EditorProvider>
  )
}
