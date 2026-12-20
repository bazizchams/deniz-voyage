import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Devis() {
  return <Document ecran="devis" ligne={['Devis']} talons={<TalonsTete titre="Devis" />} gauche={<TitrePage>Devis</TitrePage>} droite={null} />;
}
