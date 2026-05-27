async function generateQuotation(req,res,id,QuotationModel,CustomerModel,SetupModel) {
    try {
      var pdf = require('html-pdf');
      var fs = require('fs');
      var path = require('path');
      var htmll = fs.readFileSync(
        path.join(__dirname, '../views/components/billing/invoiceTemplate.ejs'),
        'utf8'
      );

      const templatePath = path.join(__dirname, '../views/components/billing/quotation.ejs');
      const html = fs.readFileSync(templatePath, 'utf8');
      var options = { 
        format: 'A4',
        base: "http://localhost:3000/img/",
     };
      var quote=await this.getQuotationDetails(req,res,id,QuotationModel)
      const customer = await CustomerModel.findOne({ name:`${quote.customer}` });
      const company = await SetupModel.findOne({});
      const companyDetails=company.companyDetails
      var template = this.modifyQuoteTemplate(html, quote,customer,companyDetails);
     // console.log(template,typeof template,html)
      pdf.create(template, options).toFile('./public/pdf/invoice.pdf', function (err, result) {
        if (err) {
          console.error(err);
          return res.status(500).send('Failed to generate invoice');
        } else {
            console.log(result); // { filename: '/app/businesscard.pdf' }
            let filePath = path.join(__dirname, '../public/pdf/invoice.pdf');
            //res.status(200).send({success:true})  
            console.log(filePath)
            return res.download(filePath);
        }
      });
    } catch (error) {
      console.error(error);
      return res.status(500).send('Server error');
    }
}