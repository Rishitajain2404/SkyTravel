/**
 * Controller for the RazorpayCheckoutPage Visualforce popup.
 * The popup runs on a Visualforce origin, so it uses @RemoteAction
 * to verify the payment server-side with Razorpay.
 */
public with sharing class RazorpayCheckoutController {

    @RemoteAction
    public static Map<String, Object> verifyPaymentRemote(
        Id paymentRecordId,
        String razorpayPaymentId,
        String razorpayOrderId
    ) {
        Map<String, Object> result = new Map<String, Object>();

        try {
            String message = RazorpayPaymentController.verifyInternal(
                paymentRecordId, razorpayPaymentId, razorpayOrderId
            );

            Flight_Payment__c payment = [
                SELECT Payment_Status__c
                FROM Flight_Payment__c
                WHERE Id = :paymentRecordId
                LIMIT 1
            ];

            result.put('success', payment.Payment_Status__c == 'Paid');
            result.put('message', message);
        } catch (Exception e) {
            result.put('success', false);
            result.put('message', e.getMessage());
        }

        return result;
    }
}
