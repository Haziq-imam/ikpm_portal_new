import React, { useEffect, useState } from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { Modal } from '../../components/common/Modal';

/** The report as it will print, before it is downloaded. */
export const PdfPreview: React.FC<{ blob: Blob; fileName: string; onClose: () => void }> = ({ blob, fileName, onClose }) => {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);

  return (
    <Modal isOpen center onClose={onClose} title="Report preview" maxWidth="1100px">
      {url && <iframe className="pdf-frame" src={url} title={fileName} />}
      <div className="crop-actions">
        {/* Phones do not show a PDF inside a page, so it can also be opened on its own */}
        <a className="btn btn-secondary" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open in new tab</a>
        <a className="btn btn-primary" href={url} download={fileName}><Download size={14} /> Download PDF</a>
      </div>
    </Modal>
  );
};
