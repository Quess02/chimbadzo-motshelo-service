function getLoanList(){
    //e.preventDefault();
    //check this out
    var form = $('.loansForm');
    var action = form.attr('action');
    var formData = form.serialize();
    //console.log(formData)
    $.ajax({
      url: '/loans/viewList',
      type: 'GET',
      data: formData,
        beforeSend:function() {
          // $('#loans').html('<div id="r" class="text-center">Loading...</div>')
        },
        success:async (data)=>{
          if(data.success===true){
              $('#loans').html(data.responseHtml)
              $('#noMatch').text("")
          }   
          else{
              $('#noMatch').text(data.responseHtml)
              $('#loans').html("")
          } 
        },
        error:function(){
            console.log('error occured');
        }
    });
  } 

function hideInput(id,id2){   
    $(`#${id}`).attr('disabled',true)
    $(`#${id2}`).attr('disabled',false)
    console.log($(`#${id2}`).val())
    noNegatives(id2)
    if($(`#${id2}`).val()==0){
        $(`#${id}`).attr('disabled',false)
    }
}
function noNegatives(id2){
    if($(`#${id2}`).val()<0){
        $(`#${id2}`).val("")
    }
}

function showLoanTerms(){
    if($('#loanTerms').hasClass('hidden')){
        $('#loanTerms').removeClass('hidden')
        $('#loanRepay').addClass('hidden')
        $('#loanCollateral').addClass('hidden')
        $('#loanDocuments').addClass('hidden')
        $('#loanMaturity').addClass('hidden')
    }
}
function showLoanRepay(){
    if($('#loanRepay').hasClass('hidden')){
        $('#loanRepay').removeClass('hidden')
        $('#loanTerms').addClass('hidden')
        $('#loanCollateral').addClass('hidden')
        $('#loanDocuments').addClass('hidden')
        $('#loanMaturity').addClass('hidden')
    }
}
function showLoanMaturity(){
    if($('#loanMaturity').hasClass('hidden')){
        $('#loanMaturity').removeClass('hidden')
        $('#loanRepay').addClass('hidden')
        $('#loanCollateral').addClass('hidden')
        $('#loanDocuments').addClass('hidden')
        $('#loanTerms').addClass('hidden')
    }
}
function showLoanCollateral(){
    if($('#loanCollateral').hasClass('hidden')){
        $('#loanCollateral').removeClass('hidden')
        $('#loanRepay').addClass('hidden')
        $('#loanTerms').addClass('hidden')
        $('#loanDocuments').addClass('hidden')
        $('#loanMaturity').addClass('hidden')
    }
}
function showLoanDocuments(){
    if($('#loanDocuments').hasClass('hidden')){
        $('#loanDocuments').removeClass('hidden')
        $('#loanRepay').addClass('hidden')
        $('#loanCollateral').addClass('hidden')
        $('#loanTerms').addClass('hidden')
        $('#loanMaturity').addClass('hidden')
    }
}

function Contact(l){
    if($('.contact').hasClass('hidden')){
        $('.contact').removeClass('hidden')
        $(l).removeClass('text-green-700')

    }
    $('.address').addClass('hidden')
    $('.persons').addClass('hidden')
    $('.documents').addClass('hidden')
    $(l).addClass('text-gray-700')


}
function address(){
    if($('.address').hasClass('hidden')){
        $('.address').removeClass('hidden')
    }
    $('.contact').addClass('hidden')
    $('.persons').addClass('hidden')
    $('.documents').addClass('hidden')


}
function persons(){
    if($('.persons').hasClass('hidden')){
        $('.persons').removeClass('hidden')
    }
    $('.contact').addClass('hidden')
    $('.address').addClass('hidden')
    $('.documents').addClass('hidden')

}
function documents(){
    if($('.documents').hasClass('hidden')){
        $('.documents').removeClass('hidden')
    }
    $('.contact').addClass('hidden')
    $('.persons').addClass('hidden')
    $('.address').addClass('hidden')

}