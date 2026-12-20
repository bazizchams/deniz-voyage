import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Caisse() {
  return <Document ecran="caisse" ligne={['Caisse']} talons={<TalonsTete titre="Caisse" />} gauche={<TitrePage>Caisse</TitrePage>} droite={null} />;
}
