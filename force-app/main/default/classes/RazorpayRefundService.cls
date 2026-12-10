/**
 * Issues Razorpay refunds for cancelled passengers / bookings.
 * issueRefund() only makes the HTTP callout (no DML) so it can run BEFORE
 * the cancellation DML in the same transaction. recordRefund() does the DML.
 */
public with sharing class RazorpayRefundService {

    // % of the cancelled fare kept as a cancellation fee. 0 = full refund.
    public static final Decimal CANCELLATION_FEE_PERCENT = 0;

    public class RefundResult {
        @AuraEnabled public Decimal amount = 0;
        @AuraEnabled public String status = 'None';   // None | Processed | Pending | Failed
        @AuraEnabled public String message = '';
        public String razorpayRefundId;
        public String razorpayPaymentId;
        public String failureReason;
        public Boolean attempted = false;
    }

    public static RefundResult issueRefund(Id bookingId, Decimal fareToRefund) {
        RefundResult result = new RefundResult();

        if (fareToRefund == null || fareToRefund <= 0) {
            result.message = 'No refund is due for this cancellation.';
            return result;
        }

        List<Flight_Payment__c> payments = [
            SELECT Id, Amount__c, Razorpay_Payment_ID__c
            FROM Flight_Payment__c
            WHERE Flight_Booking__c = :bookingId
              AND Payment_Status__c = 'Paid'
              AND Razorpay_Payment_ID__c != null
            ORDER BY CreatedDate DESC
            LIMIT 1
        ];

        if (payments.isEmpty()) {
            result.message = 'No payment was made for this booking, so no refund is needed.';
            return result;
        }

        Flight_Payment__c payment = payments[0];

        // Never refund more than what was paid.
        AggregateResult[] already = [
            SELECT SUM(Amount__c) total
            FROM Flight_Refund__c
            WHERE Flight_Booking__c = :bookingId
              AND Refund_Status__c IN ('Processed', 'Pending')
        ];
        Decimal alreadyRefunded = (Decimal) already[0].get('total');
        if (alreadyRefunded == null) {
            alreadyRefunded = 0;
        }

        Decimal refundable = payment.Amount__c - alreadyRefunded;
        Decimal refund = fareToRefund * (100 - CANCELLATION_FEE_PERCENT) / 100;
        if (refund > refundable) {
            refund = refundable;
        }
        refund = refund.setScale(2, RoundingMode.HALF_UP);

        if (refund <= 0) {
            result.message = 'This booking has already been fully refunded.';
            return result;
        }

        result.amount = refund;
        result.attempted = true;
        result.razorpayPaymentId = payment.Razorpay_Payment_ID__c;

        Integer paise = (refund * 100).setScale(0, RoundingMode.HALF_UP).intValue();

        Map<String, Object> body = new Map<String, Object>{
            'amount' => paise,
            'speed' => 'normal',
            'notes' => new Map<String, Object>{
                'bookingId' => String.valueOf(bookingId),
                'reason' => 'SkyTravel cancellation'
            }
        };

        HttpRequest req = new HttpRequest();
        req.setEndpoint(
            'callout:Razorpay_API/v1/payments/' +
            EncodingUtil.urlEncode(payment.Razorpay_Payment_ID__c, 'UTF-8') +
            '/refund'
        );
        req.setMethod('POST');
        req.setHeader('Content-Type', 'application/json');
        req.setBody(JSON.serialize(body));
        req.setTimeout(60000);

        try {
            HttpResponse res = new Http().send(req);
            Map<String, Object> parsed =
                (Map<String, Object>) JSON.deserializeUntyped(res.getBody());

            if (res.getStatusCode() == 200 || res.getStatusCode() == 201) {
                result.razorpayRefundId = (String) parsed.get('id');
                String rzpStatus = (String) parsed.get('status');
                result.status = rzpStatus == 'processed' ? 'Processed' : 'Pending';
                result.message = 'Refund of ' + refund + ' initiated. It reaches the original payment method in 5-7 working days.';
            } else {
                Map<String, Object> err = parsed.containsKey('error')
                    ? (Map<String, Object>) parsed.get('error')
                    : new Map<String, Object>();
                result.status = 'Failed';
                result.failureReason = String.valueOf(
                    err.get('description') != null
                        ? err.get('description')
                        : 'Razorpay returned HTTP ' + res.getStatusCode()
                );
                result.message = 'Cancelled, but the automatic refund failed: ' +
                    result.failureReason + ' It has been logged for manual processing.';
            }
        } catch (Exception e) {
            result.status = 'Failed';
            result.failureReason = 'Could not reach Razorpay: ' + e.getMessage();
            result.message = 'Cancelled, but the automatic refund could not be sent. It has been logged for manual processing.';
        }

        if (result.failureReason != null && result.failureReason.length() > 255) {
            result.failureReason = result.failureReason.substring(0, 255);
        }

        return result;
    }

    public static void recordRefund(
        Id bookingId,
        RefundResult result,
        String passengerName,
        String refundType
    ) {
        if (result == null || !result.attempted) {
            return;
        }

        insert new Flight_Refund__c(
            Flight_Booking__c = bookingId,
            Amount__c = result.amount,
            Currency_Code__c = 'INR',
            Passenger_Name__c = passengerName,
            Refund_Type__c = refundType,
            Refund_Status__c = result.status,
            Razorpay_Refund_ID__c = result.razorpayRefundId,
            Razorpay_Payment_ID__c = result.razorpayPaymentId,
            Failure_Reason__c = result.failureReason,
            Refund_Date__c = System.now()
        );
    }
}
