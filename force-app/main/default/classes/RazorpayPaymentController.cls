public with sharing class RazorpayPaymentController {

    public class PaymentException extends Exception {}

    // Use your actual Razorpay TEST Key ID here.
    // Never put your Key Secret in Apex or LWC.
 private static final String RAZORPAY_KEY_ID =
    'rzp_test_IeBkvfK8cxOZgQ';
    private static final String RAZORPAY_CURRENCY = 'INR';

    /**
     * Creates a Razorpay order for a pending booking.
     */
    @AuraEnabled
    public static Map<String, Object> createOrder(Id bookingId) {

        if (bookingId == null) {
            throw new AuraHandledException(
                'Booking ID is required.'
            );
        }

        Flight_Booking__c booking = [
            SELECT Id, CreatedById, Booking_Status__c,
                   Price__c, Return_Price__c
            FROM Flight_Booking__c
            WHERE Id = :bookingId
            LIMIT 1
        ];

        if (booking.CreatedById != UserInfo.getUserId()) {
            throw new AuraHandledException(
                'You cannot pay for another user\'s booking.'
            );
        }

        if (booking.Booking_Status__c != 'Pending') {
            throw new AuraHandledException(
                'Only pending bookings can be paid for.'
            );
        }

        Decimal amount = booking.Price__c == null
            ? 0
            : booking.Price__c;

        if (booking.Return_Price__c != null) {
            amount += booking.Return_Price__c;
        }

        if (amount <= 0) {
            throw new AuraHandledException(
                'Booking amount must be greater than zero.'
            );
        }

        // Razorpay expects paise: ₹100 = 10000 paise.
        Integer amountInPaise = (amount * 100).setScale(0, RoundingMode.HALF_UP).intValue();

        // Retry-safe: reuse the unpaid order of this booking instead of
        // creating a duplicate payment record every time the user retries.
        List<Flight_Payment__c> openPayments = [
            SELECT Id, Razorpay_Order_ID__c
            FROM Flight_Payment__c
            WHERE Flight_Booking__c = :booking.Id
              AND Payment_Status__c = 'Pending'
              AND Amount__c = :amount
              AND Razorpay_Order_ID__c != null
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        if (!openPayments.isEmpty()) {
            return new Map<String, Object>{
                'bookingId' => booking.Id,
                'paymentRecordId' => openPayments[0].Id,
                'orderId' => openPayments[0].Razorpay_Order_ID__c,
                'amount' => amountInPaise,
                'currency' => RAZORPAY_CURRENCY,
                'keyId' => RAZORPAY_KEY_ID
            };
        }

        Map<String, Object> requestBody =
            new Map<String, Object>{
                'amount' => amountInPaise,
                'currency' => RAZORPAY_CURRENCY,
                'receipt' => String.valueOf(booking.Id),
                'notes' => new Map<String, Object>{
                    'bookingId' => String.valueOf(booking.Id)
                }
            };

        HttpRequest req = new HttpRequest();
        req.setEndpoint('callout:Razorpay_API/v1/orders');
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        req.setBody(JSON.serialize(requestBody));
        req.setTimeout(120000);

        HttpResponse res;

        try {
            res = new Http().send(req);
        } catch (Exception e) {
            throw new AuraHandledException(
                'Could not connect to Razorpay. Check your Named Credential.'
            );
        }

        if (res.getStatusCode() != 200 &&
            res.getStatusCode() != 201) {
            String reason = 'HTTP ' + res.getStatusCode();
            try {
                Map<String, Object> errBody =
                    (Map<String, Object>) JSON.deserializeUntyped(res.getBody());
                Map<String, Object> err =
                    (Map<String, Object>) errBody.get('error');
                if (err != null && err.get('description') != null) {
                    reason = String.valueOf(err.get('description'));
                }
            } catch (Exception ignore) {
                // keep the HTTP status as the reason
            }
            throw new AuraHandledException(
                'Razorpay order creation failed: ' + reason
            );
        }

        Map<String, Object> orderResponse =
            (Map<String, Object>) JSON.deserializeUntyped(
                res.getBody()
            );

        String orderId = (String) orderResponse.get('id');

        if (String.isBlank(orderId)) {
            throw new AuraHandledException(
                'Razorpay did not return an order ID.'
            );
        }

        Flight_Payment__c payment = new Flight_Payment__c(
            Flight_Booking__c = booking.Id,
            Amount__c = amount,
            Payment_Status__c = 'Pending',
            Payment_Method__c = 'Razorpay',
            Razorpay_Order_ID__c = orderId,
            Currency__c = RAZORPAY_CURRENCY
        );

        insert payment;

        return new Map<String, Object>{
            'bookingId' => booking.Id,
            'paymentRecordId' => payment.Id,
            'orderId' => orderId,
            'amount' => amountInPaise,
            'currency' => RAZORPAY_CURRENCY,
            'keyId' => RAZORPAY_KEY_ID
        };
    }

    /**
     * Verifies the payment directly with Razorpay.
     * Confirms the booking only when the payment is captured
     * and its order ID, payment ID, amount and currency match.
     */
    public static String verifyInternal(
        Id paymentRecordId,
        String razorpayPaymentId,
        String razorpayOrderId
    ) {

        if (paymentRecordId == null ||
            String.isBlank(razorpayPaymentId) ||
            String.isBlank(razorpayOrderId)) {
            throw new PaymentException(
                'Payment details are incomplete.'
            );
        }

        Flight_Payment__c payment = [
            SELECT Id, Flight_Booking__c, Amount__c,
                   Payment_Status__c, Razorpay_Order_ID__c,
                   Razorpay_Payment_ID__c, Currency__c
            FROM Flight_Payment__c
            WHERE Id = :paymentRecordId
            LIMIT 1
        ];

        Flight_Booking__c booking = [
            SELECT Id, CreatedById, Booking_Status__c,
                   Price__c, Return_Price__c
            FROM Flight_Booking__c
            WHERE Id = :payment.Flight_Booking__c
            LIMIT 1
        ];

        if (booking.CreatedById != UserInfo.getUserId()) {
            throw new PaymentException(
                'You cannot verify another user\'s booking.'
            );
        }

        if (payment.Razorpay_Order_ID__c != razorpayOrderId) {
            throw new PaymentException(
                'The order ID does not match this payment.'
            );
        }

        if (payment.Payment_Status__c == 'Paid') {
            return 'Payment already verified.';
        }

        HttpRequest req = new HttpRequest();
        req.setEndpoint(
            'callout:Razorpay_API/v1/payments/' +
            EncodingUtil.urlEncode(
                razorpayPaymentId,
                'UTF-8'
            )
        );
        req.setMethod('GET');
        req.setTimeout(120000);

        HttpResponse res;

        try {
            res = new Http().send(req);
        } catch (Exception e) {
            throw new PaymentException(
                'Could not verify payment with Razorpay.'
            );
        }

        if (res.getStatusCode() != 200) {
            throw new PaymentException(
                'Razorpay payment lookup failed. HTTP status: ' +
                res.getStatusCode()
            );
        }

        Map<String, Object> result =
            (Map<String, Object>) JSON.deserializeUntyped(
                res.getBody()
            );

        String returnedPaymentId = (String) result.get('id');
        String returnedOrderId = (String) result.get('order_id');
        String paymentStatus = (String) result.get('status');
        String returnedCurrency = (String) result.get('currency');

        Integer returnedAmount =
            ((Decimal) result.get('amount')).intValue();

        Integer expectedAmount =
            (payment.Amount__c * 100).setScale(0, RoundingMode.HALF_UP).intValue();

        if (returnedPaymentId != razorpayPaymentId ||
            returnedOrderId != payment.Razorpay_Order_ID__c ||
            returnedAmount != expectedAmount ||
            returnedCurrency != RAZORPAY_CURRENCY ||
            payment.Currency__c != RAZORPAY_CURRENCY) {
            throw new PaymentException(
                'Payment details do not match the saved booking.'
            );
        }

        if (paymentStatus != 'captured') {
            return 'Payment is not captured yet. Current status: ' +
                paymentStatus;
        }

        payment.Razorpay_Payment_ID__c = returnedPaymentId;
        payment.Payment_Status__c = 'Paid';
        payment.Payment_Date__c = System.now();

        booking.Booking_Status__c = 'Confirmed';

        update payment;
        update booking;

        return 'Payment verified successfully. Booking confirmed.';
    }

    @AuraEnabled
    public static String verifyPayment(
        Id paymentRecordId,
        String razorpayPaymentId,
        String razorpayOrderId
    ) {
        try {
            return verifyInternal(
                paymentRecordId, razorpayPaymentId, razorpayOrderId
            );
        } catch (PaymentException e) {
            throw new AuraHandledException(e.getMessage());
        }
    }

    /**
     * Lightweight status check. The LWC polls this while the Razorpay
     * popup window is open, so it never depends on cross-window messaging.
     */
    @AuraEnabled
    public static Map<String, Object> getPaymentStatus(Id paymentRecordId) {
        if (paymentRecordId == null) {
            throw new AuraHandledException('Payment record is required.');
        }

        Flight_Payment__c payment = [
            SELECT Id, Payment_Status__c, Flight_Booking__c
            FROM Flight_Payment__c
            WHERE Id = :paymentRecordId
            LIMIT 1
        ];

        Flight_Booking__c booking = [
            SELECT Id, CreatedById, Booking_Status__c
            FROM Flight_Booking__c
            WHERE Id = :payment.Flight_Booking__c
            LIMIT 1
        ];

        if (booking.CreatedById != UserInfo.getUserId()) {
            throw new AuraHandledException(
                'You cannot view another user\'s payment.'
            );
        }

        return new Map<String, Object>{
            'paymentStatus' => payment.Payment_Status__c,
            'bookingStatus' => booking.Booking_Status__c
        };
    }
}
