const moment = require('moment');
const {calculateDueDate} = require("./commonFunctions");

exports.loanSchedule=async(loan)=> {
    //loan
    //Repayment Cycle
    let cycle = Number(loan.repaymentPlan.repaymentCycle)
    let principal = Number(loan.loanAmount)
    let numberOfInstallments = loan.maturityGap / cycle
    let installment = principal / numberOfInstallments
    let dueDate = loan.createdAt //inception date
    for (let i = 0; i < numberOfInstallments; i++) {
        dueDate = calculateDueDate(cycle, dueDate)
        let plan = {
            installment: installment,
            balance: installment,
            fees: loan.serviceFee,
            dueDate: dueDate,
        };
        loan.repaymentPlan.paymentSchedule.push(plan)
    }
}

exports.calculateDueDate = (gap, loanDate) => {
    return moment(loanDate).add(Number(gap), 'days').toDate();
};

