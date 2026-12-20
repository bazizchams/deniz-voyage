import { Modal } from './ui.jsx';

export function PaymentForm({ onClose }) { return <Modal title="Encaisser" onClose={() => onClose()} />; }
export function AnnulerRecu({ onClose }) { return <Modal title="Annuler le reçu" onClose={() => onClose()} />; }
export function Rembourser({ onClose }) { return <Modal title="Rembourser" onClose={() => onClose()} />; }
