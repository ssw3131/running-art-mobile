import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PaymentRefunds from '../../src/app/payment-refunds';
jest.mock('../../src/features/packs/PackFrame',()=>({PackFrame:({children}:any)=>children}));
test('refund inquiry opens an email draft and reports when no mail app handles it',async()=>{
 const open=jest.spyOn(Linking,'openURL').mockResolvedValue(undefined);
 await render(<PaymentRefunds/>);await fireEvent.press(screen.getByTestId('refund-contact'));
 expect(open).toHaveBeenCalledWith('mailto:runpen.team@gmail.com?subject='+encodeURIComponent('RunPen 환불 문의'));
 open.mockRejectedValueOnce(Error('no mail app'));await fireEvent.press(screen.getByTestId('refund-contact'));expect(await screen.findByRole('alert')).toHaveTextContent(/runpen.team@gmail.com/);open.mockRestore();
});
