import { Document, TalonsTete, TitrePage } from '../components/visa.jsx';

export default function Attente() {
  return <Document ecran="attente" ligne={['Liste d’attente']} talons={<TalonsTete titre="Liste d’attente" />} gauche={<TitrePage>Liste d’attente</TitrePage>} droite={null} />;
}
