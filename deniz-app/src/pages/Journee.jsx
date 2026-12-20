import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Journee() {
  return <Document ecran="journee" ligne={['Ma journée']} talons={<TalonsTete titre="Ma journée" />} gauche={<TitrePage>Ma journée</TitrePage>} droite={null} />;
}
